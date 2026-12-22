import { captureArtifact } from "@solidjs/diagnostics";
import { render } from "@solidjs/testing-library";
import type cytoscape from "cytoscape";
import { createSignal, createStore, flush, For } from "solid-js";
import { describe, expect, test } from "vitest";

import { Cytoscape, useCytoscapeState } from "../index";
import { Graph } from "./harness";

/**
 * What an update costs, from Solid's own account of it (`@solidjs/diagnostics`): how many scopes
 * re-ran, how many of them for nothing, and what Solid finds wrong with the way they did.
 */
const measure = async (update: () => void) => {
  const { artifact } = await captureArtifact(() => {
    update();
    flush();
  });
  const reruns = artifact.attribution!.reruns;
  return {
    reruns: reruns.length,
    effects: reruns.filter((run) => run.nodeKind === "effect").length,
    wasted: reruns.filter((run) => !run.changed).length,
    diagnostics: artifact.diagnostics.map((diagnostic) => diagnostic.code),
  };
};

const setup = (size: number) => {
  const node = (i: number) => ({ data: { id: `n${i}`, load: 0 }, position: { x: i, y: 0 } });
  const [state, setState] = createStore({ nodes: Array.from({ length: size }, (_, i) => node(i)) });
  const [label, setLabel] = createSignal("a");
  const [zoom, setZoom] = createSignal(1);
  let cy!: cytoscape.Core;
  const Zoom = () => <output>{useCytoscapeState("zoom", (cy) => cy.zoom())()}</output>;
  const App = () => (
    <Graph
      onCreate={(created) => (cy = created)}
      elements={state}
      zoom={zoom()}
      layout={{ name: "preset" }}
      stylesheet={[{ selector: "node", style: { width: 10 } }]}
    >
      <For each={["x", "y", "z"]}>
        {(id) => <Cytoscape.Node id={id} data={{ label: label() }} />}
      </For>
      <Zoom />
    </Graph>
  );
  return { App, node, setState, setLabel, setZoom, cy: () => cy };
};

describe("efficiency", () => {
  test("mounting re-runs the same few scopes whatever the size of the graph", async () => {
    const small = await measure(() => render(() => setup(5).App()));
    const large = await measure(() => render(() => setup(500).App()));

    expect(large.reruns).toBe(small.reruns);
    expect(large.wasted).toBe(0);
    // The content above the graph waits for the instance, for less than a frame. It is the only
    // thing Solid remarks on: no effect that corrects what another has just shown, for one.
    expect(large.diagnostics).toEqual(["FALLBACK_FLASH"]);
  });

  test("an update re-runs what it touches, and nothing in vain", async () => {
    const { App, node, setState, setLabel, setZoom, cy } = setup(500);
    render(() => <App />);
    flush();
    const clean = { wasted: 0, diagnostics: [] };

    // The element's memo, its effect, and the sync of the graph.
    expect(
      await measure(() =>
        setState((s) => {
          s.nodes[7]!.data.load = 5;
        }),
      ),
    ).toMatchObject({ reruns: 3, ...clean });

    // Three elements, and one sync for all of them.
    expect(await measure(() => setLabel("b"))).toMatchObject({ reruns: 3 * 2 + 1, ...clean });

    // The list, what renders it, and the sync: none of the other 500 elements.
    expect(
      await measure(() =>
        setState((s) => {
          s.nodes.push(node(1000));
        }),
      ),
    ).toMatchObject({ reruns: 6, ...clean });

    // The options, and the content that shows the zoom. Not the elements, the style or the layout.
    expect(await measure(() => setZoom(2))).toMatchObject({ reruns: 3, ...clean });

    // What the user does re-runs nothing but what shows it.
    expect(await measure(() => cy().zoom(3))).toMatchObject({ reruns: 2, ...clean });
  });

  test("a new list that says the same, in another order, does not reach the graph", async () => {
    const make = () => ["a", "b", "c"].map((id) => ({ data: { id, load: 1 } }));
    const [elements, setElements] = createSignal(make());
    render(() => <Graph elements={elements()} />);
    flush();

    const { effects } = await measure(() => setElements(make().reverse()));

    // What follows the list. Not those that declare the elements, nor the sync of the graph.
    expect(effects).toBe(1);
  });
});
