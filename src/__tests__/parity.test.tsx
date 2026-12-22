import type { JSX } from "@solidjs/web";
import cytoscape from "cytoscape";
import { createSignal, createStore, flush, For } from "solid-js";
import { describe, expect, test } from "vitest";

import { Cytoscape } from "../index";
import type { CytoscapeProps, EdgeProps, GraphElements, NodeProps } from "../types";
import { Graph, ids, mount } from "./harness";

// Compares the library with Cytoscape itself, so that nothing Cytoscape can express gets lost on
// the way. The types below fail `tsc` when a version of Cytoscape adds something to its options or
// to its elements: it has to be supported, or listed here with the reason why it is not.

/** Fails to compile unless `Missing` is empty. */
type Nothing<Missing extends never> = Missing;

type NotOnComponents =
  | "group" // which component it is
  | "css" // another name for `style`
  | "removed"; // Cytoscape's `json()` has it, and its constructor ignores it
export type NodeGaps = Nothing<
  Exclude<keyof cytoscape.NodeDefinition, keyof NodeProps | NotOnComponents>
>;
export type EdgeGaps = Nothing<
  Exclude<
    keyof cytoscape.EdgeDefinition,
    | keyof EdgeProps
    | NotOnComponents
    // An edge is where its nodes are, and cannot be dragged.
    | "position"
    | "renderedPosition"
    | "locked"
    | "grabbable"
  >
>;

type Declared = cytoscape.ElementDefinition & { readonly data: { readonly id: string } };

const state = (cy: cytoscape.Core) => {
  // A compound node is where its children are, which Cytoscape works out when it is asked.
  cy.elements().boundingBox();
  return Object.fromEntries(
    cy.elements().map((element) => {
      const { group, data, position, selected, selectable, locked, grabbable, pannable } =
        element.json() as unknown as Declared;
      return [
        element.id(),
        {
          ...{ group, data, selected, selectable, locked, grabbable, pannable },
          ...(element.isNode() && { position, parent: ids(element.parent()) }),
          classes: element.classes(),
          scratch: element.scratch(),
        },
      ];
    }),
  );
};

const inCytoscape = (elements: GraphElements) =>
  cytoscape({
    headless: true,
    styleEnabled: true,
    zoom: 2,
    pan: { x: 10, y: 10 },
    layout: { name: "preset", fit: false },
    elements: structuredClone(elements) as cytoscape.ElementDefinition[],
  });

const graphOf = (props: { elements?: GraphElements; children?: () => JSX.Element }) =>
  mount((onCreate) => (
    <Graph
      onCreate={onCreate}
      zoom={2}
      pan={{ x: 10, y: 10 }}
      layout={{ name: "preset" }}
      elements={props.elements}
    >
      {props.children?.()}
    </Graph>
  )).cy;

describe("a graph with everything in it", () => {
  const ELEMENTS: cytoscape.ElementDefinition[] = [
    { data: { id: "team", label: "Team" }, classes: "group big" },
    { data: { id: "pair", parent: "team" } },
    {
      data: { id: "ann", parent: "pair", tags: { seen: [1, 2] }, source: "crm", target: 5 },
      group: "nodes",
      position: { x: 1, y: 2 },
      selected: true,
      scratch: { _app: { row: 1 } },
    },
    {
      data: { id: "bob", parent: "team" },
      position: { x: 50, y: 2 },
      selectable: false,
      locked: true,
      grabbable: false,
      pannable: true,
    },
    { data: { id: "cat" }, renderedPosition: { x: 210, y: 110 } },
    { data: { id: "first", source: "ann", target: "bob", parent: "p1" }, classes: ["x", "y"] },
    { data: { id: "second", source: "ann", target: "bob" }, pannable: false, selected: true },
    { data: { id: "back", source: "bob", target: "ann" }, selectable: false },
    { data: { id: "loop", source: "ann", target: "ann" }, scratch: { _app: 2 } },
    { data: { id: "toGroup", source: "cat", target: "team", weight: 3 } },
  ];

  test("comes out of `elements` as Cytoscape makes it", () => {
    const expected = state(inCytoscape(ELEMENTS));
    // What makes the comparison worth something: Cytoscape did take the unusual parts.
    expect(expected["cat"]).toMatchObject({ position: { x: 100, y: 50 } });
    expect(expected["ann"]).toMatchObject({ data: { source: "crm", target: 5 } });

    expect(state(graphOf({ elements: ELEMENTS }))).toEqual(expected);
  });

  test("comes out of JSX as Cytoscape makes it", () => {
    const cy = graphOf({
      children: () => (
        <>
          <Cytoscape.Edge id="toGroup" source="cat" target="team" data={{ weight: 3 }} />
          <Cytoscape.Node id="team" data={{ label: "Team" }} classes="group big">
            <Cytoscape.Node id="pair">
              <Cytoscape.Node
                id="ann"
                data={{ tags: { seen: [1, 2] }, source: "crm", target: 5 }}
                position={{ x: 1, y: 2 }}
                selected
                scratch={{ _app: { row: 1 } }}
              />
              <Cytoscape.Edge id="loop" source="ann" target="ann" scratch={{ _app: 2 }} />
            </Cytoscape.Node>
            <Cytoscape.Node
              id="bob"
              position={{ x: 50, y: 2 }}
              selectable={false}
              locked
              grabbable={false}
              pannable
            />
          </Cytoscape.Node>
          <Cytoscape.Node id="cat" renderedPosition={{ x: 210, y: 110 }} />
          <Cytoscape.Edge
            id="first"
            source="ann"
            target="bob"
            data={{ parent: "p1" }}
            classes={["x", "y"]}
          />
          <Cytoscape.Edge id="second" source="ann" target="bob" pannable={false} selected />
          <Cytoscape.Edge id="back" source="bob" target="ann" selectable={false} />
        </>
      ),
    });

    expect(state(cy)).toEqual(state(inCytoscape(ELEMENTS)));
  });

  test("goes from one graph to another through `cy.json()`", () => {
    const { elements } = inCytoscape(ELEMENTS).json() as { elements: GraphElements };

    expect(state(graphOf({ elements }))).toEqual(state(inCytoscape(elements)));
  });
});

describe("elements", () => {
  test("the list an element is in says what it is, unless the element does", () => {
    const elements = {
      nodes: [{ data: { id: "a", source: "crm", target: "mail" } }, { data: { id: "b" } }],
      edges: [{ data: { id: "ab", source: "a", target: "b" } }],
    };
    const cy = graphOf({ elements });

    expect(ids(cy.nodes())).toEqual(["a", "b"]);
    expect(ids(cy.edges())).toEqual(["ab"]);
    expect(cy.$id("a").data()).toEqual({ id: "a", source: "crm", target: "mail" });
  });

  test("edges without ids between the same nodes are each there, and updated", () => {
    const edge = (weight: number) => ({ data: { source: "a", target: "b", weight } });
    const nodes = [{ data: { id: "a" } }, { data: { id: "b" } }];
    const [elements, setElements] = createSignal<GraphElements>([...nodes, edge(1), edge(2)]);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);
    const weights = () => cy.edges().map((e) => e.data("weight") as number);
    expect(weights()).toEqual([1, 2]);

    setElements([...nodes, edge(7), edge(2), edge(3)]);
    flush();
    expect(weights()).toEqual([7, 2, 3]);

    setElements([...nodes, edge(9)]);
    flush();
    expect(weights()).toEqual([9]);
  });

  test("a row given as data brings its own id and parent, unless the component says otherwise", () => {
    const rows = [
      { id: "own", parent: "team" },
      { id: "nested", parent: "team" },
    ];
    const cy = graphOf({
      children: () => (
        <>
          <Cytoscape.Node id="team" />
          <Cytoscape.Node id="other">
            <Cytoscape.Node id="nested" data={rows[1]} />
          </Cytoscape.Node>
          <Cytoscape.Node id="own" data={rows[0]} />
          <For each={[{ id: "row-7" }, { id: 8 }]}>
            {(row) => <Cytoscape.Edge source="own" target="other" data={row} />}
          </For>
          <Cytoscape.Edge id="prop" source="own" target="other" data={{ id: "data" }} />
        </>
      ),
    });

    expect(ids(cy.edges())).toEqual(["8", "prop", "row-7"]);
    expect(ids(cy.$id("own").parent())).toEqual(["team"]);
    expect(ids(cy.$id("nested").parent())).toEqual(["other"]);
  });

  test("a data field with any name is changed and removed, and the style follows", () => {
    const [data, setData] = createSignal<Record<string, unknown>>({
      source: "crm",
      "first name": "Ann",
      "a.b": 1,
    });
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        stylesheet={[{ selector: "node[source = 'mail']", style: { width: 77 } }]}
      >
        <Cytoscape.Node id="a" data={data()} />
      </Graph>
    ));

    setData({ source: "mail", "first name": "Bob", "a.b": 2 });
    flush();
    expect(cy.$id("a").data()).toMatchObject({ source: "mail", "first name": "Bob", "a.b": 2 });
    expect(cy.$id("a").width()).toBe(77);

    setData({});
    flush();
    expect(Object.values(cy.$id("a").data() as object).filter((v) => v !== undefined)).toEqual([
      "a",
    ]);
    expect(cy.$id("a").width()).toBe(30);
  });

  test("a rendered position is followed, in the pixels of the viewport", () => {
    const [x, setX] = createSignal(210);
    const cy = graphOf({
      children: () => <Cytoscape.Node id="a" renderedPosition={{ x: x(), y: 110 }} locked />,
    });
    expect(cy.$id("a").position()).toEqual({ x: 100, y: 50 });

    setX(410);
    flush();
    expect(cy.$id("a").position()).toEqual({ x: 200, y: 50 });
  });
});

describe("graph options", () => {
  type Option =
    | Exclude<keyof cytoscape.CytoscapeOptions, "container" | "elements" | "layout" | "style">
    | "multiClickDebounceTime"; // not in the typings of 3.31

  /** Options that Cytoscape reads when it is created, and has no way to change. */
  type ReadOnce =
    | "headless"
    | "styleEnabled"
    | "hideEdgesOnViewport"
    | "hideLabelsOnViewport"
    | "textureOnViewport"
    | "motionBlur"
    | "motionBlurOpacity"
    | "wheelSensitivity"
    | "pixelRatio"
    | "webgl"
    | "webglDebug"
    | "webglTexSize"
    | "webglTexRows"
    | "webglBatchSize"
    | "webglTexPerBatch"
    | "touchTapThreshold"
    | "desktopTapThreshold";

  /** All the others, with a value to start from and one to change to. */
  const CHANGES: {
    readonly [K in Exclude<Option, ReadOnce>]-?: readonly [CytoscapeProps[K], CytoscapeProps[K]];
  } = {
    data: [{ title: "One" }, { title: "Two" }],
    minZoom: [0.5, 0.25],
    maxZoom: [4, 8],
    zoom: [1, 2],
    pan: [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ],
    zoomingEnabled: [true, false],
    userZoomingEnabled: [true, false],
    panningEnabled: [true, false],
    userPanningEnabled: [true, false],
    boxSelectionEnabled: [true, false],
    selectionType: ["single", "additive"],
    autolock: [false, true],
    autoungrabify: [false, true],
    autounselectify: [false, true],
    multiClickDebounceTime: [100, 900],
  };

  test.each(Object.entries(CHANGES))("%s is applied, and followed", (name, [first, second]) => {
    const [value, setValue] = createSignal<unknown>(first);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} {...{ [name]: value() }} />);
    const get = () => (cy as unknown as Record<string, () => unknown>)[name]!();
    expect(get()).toEqual(first);

    setValue(() => second);
    flush();
    expect(get()).toEqual(second);
  });

  test("data written inline is applied when it changes, not whenever another option does", () => {
    const [locked, setLocked] = createSignal(false);
    const [open, setOpen] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} data={{ tags: { open: open() } }} autolock={locked()} />
    ));
    cy.data("tags", "mine");

    setLocked(true);
    flush();
    expect(cy.data("tags")).toBe("mine");

    setOpen(false);
    flush();
    expect(cy.data("tags")).toEqual({ open: false });
  });

  test("options can be spread from a signal", () => {
    // Fails on Solid's own warning when a prop is read where a new one goes unnoticed.
    const [options, setOptions] = createSignal<CytoscapeProps>({ zoom: 1 });
    let outer: HTMLElement | undefined;
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} {...options()} ref={(el) => (outer = el)} />
    ));

    setOptions({ zoom: 2, role: "img", elements: [{ data: { id: "a" } }] });
    flush();

    expect(cy.zoom()).toBe(2);
    expect(ids(cy.nodes())).toEqual(["a"]);
    expect(outer).toHaveAttribute("role", "img");
  });

  test("the graph's data is a copy, followed by field, and keeps what was added to it", () => {
    const [data, setData] = createStore({ title: "One", tags: { open: true } });
    const [locked, setLocked] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} data={data} autolock={locked()} />
    ));
    cy.data("mine", 1);
    cy.data("title", "Renamed");
    expect(data).toEqual({ title: "One", tags: { open: true } });

    setLocked(true);
    flush();
    expect(cy.data("title")).toBe("Renamed");

    setData((d) => {
      d.tags.open = false;
    });
    flush();
    expect(cy.data()).toEqual({ title: "Renamed", tags: { open: false }, mine: 1 });
  });
});
