import { createSignal, createStore, Show } from "solid-js";

import { Cytoscape } from "../src";

/** A graph in a tab that is not shown at first. */
export const HiddenTab = () => {
  const [shown, setShown] = createSignal(false);
  return (
    <>
      <button onClick={() => setShown(true)}>Show</button>
      <div style={{ display: shown() ? "block" : "none" }}>
        <Cytoscape
          style={{ height: "300px" }}
          layout={{ name: "circle" }}
          elements={[{ data: { id: "a" } }, { data: { id: "b" } }, { data: { id: "c" } }]}
        />
      </div>
    </>
  );
};

/** A graph that comes and goes, with a layout that is still running when it does. */
export const Toggled = () => {
  const [shown, setShown] = createSignal(true);
  return (
    <>
      <button onClick={() => setShown((on) => !on)}>Toggle</button>
      <Show when={shown()}>
        <Cytoscape
          style={{ height: "300px" }}
          layout={{ name: "circle", animate: true, animationDuration: 2000 }}
          elements={[{ data: { id: "a" } }, { data: { id: "b" } }]}
        />
      </Show>
    </>
  );
};

/** A graph of 300 nodes, for counting how often the canvas is drawn. */
export const Large = () => {
  const [graph, setGraph] = createStore({
    nodes: Array.from({ length: 300 }, (_, i) => ({
      data: { id: `n${i}`, load: 0 },
      position: { x: (i % 20) * 30, y: Math.floor(i / 20) * 30 },
    })),
  });
  const write = (count: number) => () =>
    setGraph((draft) => {
      for (let i = 0; i < count; i++) draft.nodes[i]!.data.load += 1;
    });
  return (
    <>
      <button onClick={write(1)}>Write 1</button>
      <button onClick={write(100)}>Write 100</button>
      <Cytoscape
        style={{ height: "500px" }}
        elements={graph}
        stylesheet={[
          { selector: "node", style: { "background-color": "mapData(load, 0, 9, blue, red)" } },
        ]}
      />
    </>
  );
};
