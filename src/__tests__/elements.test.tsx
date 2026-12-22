import type cytoscape from "cytoscape";
import { createProjection, createSignal, createStore, flush, For, reconcile, Show } from "solid-js";
import { describe, expect, test, vi } from "vitest";

import { Cytoscape } from "../index";
import type { GraphElements } from "../types";
import { Graph, ids, messageOf, mount, parentOf, record } from "./harness";

type Item = cytoscape.ElementDefinition;

describe("children", () => {
  test("declares nodes, edges and nested compound nodes, in any order", () => {
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Edge id="ab" source="a" target="b" data={{ weight: 3 }} />
        <Cytoscape.Node id="group">
          <Cytoscape.Node id="a" data={{ label: "A" }} position={{ x: 10, y: 20 }} />
        </Cytoscape.Node>
        <Cytoscape.Node id="b" parent="group" classes="big red" selected />
      </Graph>
    ));

    expect(ids(cy.nodes())).toEqual(["a", "b", "group"]);
    expect(cy.$id("ab").data()).toEqual({ id: "ab", source: "a", target: "b", weight: 3 });
    expect(ids(cy.$id("group").children())).toEqual(["a", "b"]);
    expect(cy.$id("a").data("label")).toBe("A");
    expect(cy.$id("a").position()).toEqual({ x: 10, y: 20 });
    expect(cy.$id("b").classes()).toEqual(["big", "red"]);
    expect(cy.$id("b").selected()).toBe(true);
  });

  test("a changed prop patches that element only", () => {
    const [label, setLabel] = createSignal("A");
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" data={{ label: label() }} />
        <Cytoscape.Node id="b" data={{ label: "B" }} />
        <Cytoscape.Edge source="a" target="b" />
      </Graph>
    ));
    const log = record(cy, "add remove data move position");

    setLabel("A2");
    flush();

    expect(log).toEqual(["data a"]);
    expect(cy.$id("a").data("label")).toBe("A2");
  });

  test("<For> and <Show> add and remove elements", () => {
    const [names, setNames] = createSignal(["a", "b"]);
    const [shown, setShown] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <For each={names()}>{(name) => <Cytoscape.Node id={name} />}</For>
        <Show when={shown()}>
          <Cytoscape.Edge id="edge" source="a" target="b" />
        </Show>
      </Graph>
    ));
    const log = record(cy, "add remove");

    setNames(["b", "c"]);
    setShown(true);
    flush();
    expect(log).toEqual(["add c", "remove a"]);

    setNames(["a", "b"]);
    flush();
    // The edge was declared all along: it appears with its missing node.
    expect(ids(cy.elements())).toEqual(["a", "b", "edge"]);
  });

  test("handing an id from one component to another keeps the element", () => {
    const [first, setFirst] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Show when={first()} fallback={<Cytoscape.Node id="a" data={{ from: "second" }} />}>
          <Cytoscape.Node id="a" data={{ from: "first", extra: 1 }} />
        </Show>
      </Graph>
    ));
    const log = record(cy, "add remove");

    setFirst(false);
    flush();

    expect(log).toEqual([]);
    expect(cy.$id("a").data()).toEqual({ id: "a", from: "second" });
  });

  test("two elements can swap their ids", () => {
    const warn = vi.spyOn(console, "warn");
    const [swapped, setSwapped] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id={swapped() ? "b" : "a"} data={{ from: "first" }} />
        <Cytoscape.Node id={swapped() ? "a" : "b"} data={{ from: "second" }} />
      </Graph>
    ));

    setSwapped(true);
    flush();

    expect(cy.$id("a").data("from")).toBe("second");
    expect(cy.$id("b").data("from")).toBe("first");
    expect(warn).not.toHaveBeenCalled();
  });

  test("a node reads its <Show> value only while there is one", () => {
    const [user, setUser] = createSignal<{ name: string } | undefined>({ name: "Ann" });
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Show when={user()}>
          {(current) => <Cytoscape.Node id="user" data={{ label: current().name }} />}
        </Show>
      </Graph>
    ));
    expect(cy.$id("user").data("label")).toBe("Ann");

    setUser(undefined);
    flush();

    expect(ids(cy.elements())).toEqual([]);
  });

  test("a changed id replaces the element", () => {
    const [id, setId] = createSignal("a");
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id={id()}>
          <Cytoscape.Node id="child" />
        </Cytoscape.Node>
      </Graph>
    ));

    setId("b");
    flush();

    expect(ids(cy.elements())).toEqual(["b", "child"]);
    expect(parentOf(cy, "child")).toBe("b");
  });

  test("a node declared in several places exists while one of them does", () => {
    const warn = vi.spyOn(console, "warn");
    const [orders, setOrders] = createStore([
      { id: "o1", items: [{ sku: "tea", name: "Tea" }] },
      {
        id: "o2",
        items: [
          { sku: "tea", name: "Tea" },
          { sku: "jam", name: "Jam" },
        ],
      },
    ]);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <For each={orders}>
          {(order) => (
            <>
              <Cytoscape.Node id={order.id} />
              <For each={order.items}>
                {(item) => (
                  <>
                    <Cytoscape.Node id={item.sku} data={{ label: item.name }} />
                    <Cytoscape.Edge
                      id={`${order.id}-${item.sku}`}
                      source={order.id}
                      target={item.sku}
                    />
                  </>
                )}
              </For>
            </>
          )}
        </For>
      </Graph>
    ));
    expect(ids(cy.elements())).toEqual(["jam", "o1", "o1-tea", "o2", "o2-jam", "o2-tea", "tea"]);

    // The last to declare it goes, then the only one left.
    setOrders((all) => {
      all.splice(1, 1);
    });
    flush();
    expect(ids(cy.elements())).toEqual(["o1", "o1-tea", "tea"]);
    expect(cy.$id("tea").data("label")).toBe("Tea");

    setOrders((all) => {
      all.splice(0, 1);
    });
    flush();
    expect(ids(cy.elements())).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("a change that all declarations of a node share does not warn, one that they do not does", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [shared, setShared] = createSignal("one");
    const [first, setFirst] = createSignal<string>();
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" data={{ label: first() ?? shared() }} />
        <Cytoscape.Node id="a" data={{ label: shared() }} />
      </Graph>
    ));

    setShared("two");
    flush();
    expect(cy.$id("a").data("label")).toBe("two");
    expect(warn).not.toHaveBeenCalled();

    setFirst("other");
    flush();
    expect(warn.mock.calls).toEqual([
      ['[solid-cytoscape] The id "a" is declared more than once, and the declarations differ.'],
    ]);
  });

  test("throws outside a graph", () => {
    expect(messageOf(() => <Cytoscape.Node id="a" />)).toBe(
      "[solid-cytoscape] <Cytoscape.Node> must be used inside <Cytoscape>.",
    );
  });
});

describe("the elements prop", () => {
  test("takes a flat list, next to children, and a list of each group", () => {
    const [elements, setElements] = createSignal<GraphElements>([
      { data: { id: "a" } },
      { data: { source: "a", target: "child" } },
    ]);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} elements={elements()}>
        <Cytoscape.Node id="child" />
      </Graph>
    ));
    expect(ids(cy.nodes())).toEqual(["a", "child"]);
    expect(cy.edges().map((edge) => edge.data("target") as string)).toEqual(["child"]);

    setElements({
      nodes: [{ data: { id: "a" } }, { data: { id: "z" } }],
      edges: [{ data: { id: "az", source: "a", target: "z" } }],
    });
    flush();
    expect(ids(cy.elements())).toEqual(["a", "az", "child", "z"]);
  });

  test("a new list of equal elements changes nothing", () => {
    const make = (): Item[] => [
      { data: { id: "a", n: 1 }, position: { x: 1, y: 2 }, classes: "x y" },
      { data: { id: "b" } },
      { data: { source: "a", target: "b" } },
    ];
    const [elements, setElements] = createSignal(make());
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);
    const log = record(cy);

    setElements(make());
    flush();

    expect(log).toEqual([]);
  });

  test("a data field that is gone is removed", () => {
    const [elements, setElements] = createSignal<Item[]>([{ data: { id: "a", old: 1, kept: 2 } }]);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);

    setElements([{ data: { id: "a", kept: 2, fresh: 3 } }]);
    flush();

    expect(cy.$id("a").data()).toEqual({ id: "a", kept: 2, fresh: 3 });
  });

  test("a written store field updates one element", () => {
    const [state, setState] = createStore({
      nodes: [
        { data: { id: "a", stats: { load: 1 } }, position: { x: 0, y: 0 } },
        { data: { id: "b", stats: { load: 1 } }, position: { x: 0, y: 0 } },
      ],
    });
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={state} />);
    const log = record(cy, "add remove data position");

    setState((s) => {
      s.nodes[1]!.data.stats.load = 9;
    });
    flush();
    expect(log).toEqual(["data b"]);
    expect(cy.$id("b").data("stats")).toEqual({ load: 9 });

    setState((s) => {
      s.nodes[0]!.position.x = 50;
      s.nodes.push({ data: { id: "c", stats: { load: 0 } }, position: { x: 5, y: 5 } });
    });
    flush();
    expect(log.slice(1).sort()).toEqual(["add c", "position a"]);
  });

  test("a projection reconciled by id updates what differs", () => {
    const row = (id: string, load: number) => ({ id, data: { id, load } });
    const [rows, setRows] = createSignal([row("a", 1), row("b", 1), row("c", 1)]);
    const Live = (props: { onCreate: (cy: cytoscape.Core) => void }) => {
      const graph = createProjection<{ nodes: ReturnType<typeof row>[] }>(
        (draft) => {
          reconcile(rows(), "id")(draft.nodes);
        },
        { nodes: [] },
      );
      return <Graph onCreate={props.onCreate} elements={graph} />;
    };
    const { cy } = mount((onCreate) => <Live onCreate={onCreate} />);
    const log = record(cy, "add remove data");

    setRows([row("c", 1), row("a", 1), row("b", 7)]);
    flush();

    expect(log).toEqual(["data b"]);
    expect(cy.$id("b").data("load")).toBe(7);
  });

  test("leaves the caller's objects alone", () => {
    const element = Object.freeze({
      data: Object.freeze({ id: "a" }),
      position: Object.freeze({ x: 1, y: 1 }),
    });
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={[element]} />);

    cy.$id("a").position({ x: 9, y: 9 });
    cy.$id("a").data("by", "cytoscape");

    expect(element).toEqual({ data: { id: "a" }, position: { x: 1, y: 1 } });
  });

  test("a node without an id throws", () => {
    expect(messageOf(() => <Graph elements={[{ data: {} }]} />)).toBe(
      "[solid-cytoscape] A node needs an id (`data.id`): updates are matched by it.",
    );
  });

  test("numeric ids are matched as strings", () => {
    const make = (label: string) =>
      [
        { data: { id: 1, label } },
        { data: { id: 2 } },
        { data: { id: 3, source: 1, target: 2 } },
      ] as unknown as Item[];
    const [elements, setElements] = createSignal(make("one"));
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);
    const log = record(cy, "add remove data");

    setElements([{ data: { id: "1", label: "uno" } }, ...make("").slice(1)]);
    flush();

    expect(ids(cy.elements())).toEqual(["1", "2", "3"]);
    expect(log).toEqual(["data 1"]);
  });
});

describe("structure", () => {
  test("an edge leaves with its node, and comes back with it", () => {
    const [shown, setShown] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" />
        <Show when={shown()}>
          <Cytoscape.Node id="b" />
        </Show>
        <Cytoscape.Edge id="ab" source="a" target="b" />
      </Graph>
    ));

    setShown(false);
    flush();
    expect(ids(cy.elements())).toEqual(["a"]);

    setShown(true);
    flush();
    expect(ids(cy.elements())).toEqual(["a", "ab", "b"]);
  });

  test("a node joins its parent when the parent comes later", () => {
    const [elements, setElements] = createSignal<Item[]>([{ data: { id: "a", parent: "p" } }]);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);
    expect(parentOf(cy, "a")).toBeUndefined();

    setElements((all) => [...all, { data: { id: "p" } }]);
    flush();

    expect(parentOf(cy, "a")).toBe("p");
  });

  test("removing a compound node keeps its declared children", () => {
    const [elements, setElements] = createSignal<Item[]>([
      { data: { id: "p" } },
      { data: { id: "a", parent: "p" } },
      { data: { id: "b" } },
      { data: { id: "ab", source: "a", target: "b" } },
    ]);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);

    setElements((all) => all.filter((element) => element.data.id !== "p"));
    flush();
    expect(ids(cy.elements())).toEqual(["a", "ab", "b"]);
    expect(cy.$id("a").parent().empty()).toBe(true);

    // The child still asks for that parent, and gets it when it is back.
    setElements((all) => [...all, { data: { id: "p" } }]);
    flush();
    expect(parentOf(cy, "a")).toBe("p");
  });

  test("moving a node to another parent, in the update that removes the old one, keeps it", () => {
    const [elements, setElements] = createSignal<Item[]>([
      { data: { id: "old" } },
      { data: { id: "a", parent: "old" } },
    ]);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);
    cy.$id("a").select();
    const log = record(cy, "add remove");

    setElements([{ data: { id: "new" } }, { data: { id: "a", parent: "new" } }]);
    flush();

    expect(log).toEqual(["add new", "remove old"]);
    expect(parentOf(cy, "a")).toBe("new");
    expect(cy.$id("a").selected()).toBe(true);
  });

  test("an edge follows its source and target, without being created again", () => {
    const [target, setTarget] = createSignal("b");
    const [gone, setGone] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" />
        <Show when={!gone()}>
          <Cytoscape.Node id="b" />
        </Show>
        <Cytoscape.Node id="c" />
        <Cytoscape.Edge id="e" source="a" target={target()} />
      </Graph>
    ));
    const log = record(cy, "add remove");

    setTarget("c");
    setGone(true);
    flush();

    expect(log).toEqual(["remove b"]);
    expect(cy.$id("e").target().id()).toBe("c");
  });

  test("an edge is held back while one of its nodes is missing", () => {
    const [target, setTarget] = createSignal("b");
    const error = vi.spyOn(console, "error");
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" />
        <Cytoscape.Node id="b" />
        <Cytoscape.Edge id="e" source="a" target={target()} data={{ target: target() }} />
      </Graph>
    ));
    expect(cy.$id("e").nonempty()).toBe(true);

    setTarget("nowhere");
    flush();
    expect(cy.$id("e").nonempty()).toBe(false);

    setTarget("b");
    flush();
    expect(cy.$id("e").nonempty()).toBe(true);
    // Cytoscape logs an error for an edge without its nodes: it never got one.
    expect(error).not.toHaveBeenCalled();
  });

  test("an element can turn from a node into an edge", () => {
    const [elements, setElements] = createSignal<Item[]>([
      { data: { id: "a" } },
      { data: { id: "b" } },
      { data: { id: "x" } },
      { data: { id: "ax", source: "a", target: "x" } },
    ]);
    const { cy } = mount((onCreate) => <Graph onCreate={onCreate} elements={elements()} />);

    setElements([
      { data: { id: "a" } },
      { data: { id: "b" } },
      { data: { id: "x", source: "a", target: "b" } },
    ]);
    flush();

    expect(ids(cy.nodes())).toEqual(["a", "b"]);
    expect(ids(cy.edges())).toEqual(["x"]);
  });

  test("elements added by hand are left alone, and can be connected to", () => {
    const [target, setTarget] = createSignal("a");
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" />
        <Cytoscape.Edge id="e" source="a" target={target()} />
      </Graph>
    ));

    cy.add({ data: { id: "by-hand" } });
    setTarget("by-hand");
    flush();

    expect(ids(cy.elements())).toEqual(["a", "by-hand", "e"]);
    expect(cy.$id("e").target().id()).toBe("by-hand");
  });
});

describe("elements added by hand", () => {
  test("become the declared one when it comes, and keep what it does not declare", () => {
    const error = vi.spyOn(console, "error");
    const [shown, setShown] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Show when={shown()}>
          <Cytoscape.Node id="a" data={{ label: "declared" }} />
        </Show>
      </Graph>
    ));
    cy.add({ data: { id: "a", own: 1 } });

    setShown(true);
    flush();

    expect(cy.$id("a").data()).toEqual({ id: "a", own: 1, label: "declared" });
    // Cytoscape logs an error for a second element with the same id.
    expect(error).not.toHaveBeenCalled();
  });

  test("outlive the declared node they are in", () => {
    const [shown, setShown] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Show when={shown()}>
          <Cytoscape.Node id="p" />
        </Show>
      </Graph>
    ));
    cy.add({ data: { id: "by-hand", parent: "p" } });

    setShown(false);
    flush();

    expect(ids(cy.elements())).toEqual(["by-hand"]);
  });

  test("edges get their defaults back too", () => {
    const [on, setOn] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        elements={[
          { data: { id: "a" } },
          { data: { id: "e", source: "a", target: "a" }, ...(on() && { pannable: false }) },
        ]}
      />
    ));
    expect(cy.$id("e").pannable()).toBe(false);

    setOn(false);
    flush();

    // Dragging an edge pans the graph, unlike dragging a node.
    expect(cy.$id("e").pannable()).toBe(true);
  });
});

describe("what the user did", () => {
  test("stays until the declaration of that very thing changes", () => {
    const [label, setLabel] = createSignal("A");
    const [x, setX] = createSignal(0);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node
          id="a"
          data={{ label: label() }}
          position={{ x: x(), y: 0 }}
          classes="declared"
        />
      </Graph>
    ));
    const node = cy.$id("a");
    node.position({ x: 300, y: 300 });
    node.select();
    node.addClass("by-hand");

    setLabel("A2");
    flush();
    expect(node.position()).toEqual({ x: 300, y: 300 });
    expect(node.selected()).toBe(true);
    expect(node.classes()).toEqual(["declared", "by-hand"]);

    setX(5);
    flush();
    expect(node.position()).toEqual({ x: 5, y: 0 });
  });

  test("a flag that is no longer declared goes back to its default", () => {
    const [on, setOn] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node
          id="a"
          selected={on() || undefined}
          locked={on() || undefined}
          grabbable={on() ? false : undefined}
        />
      </Graph>
    ));
    const state = () => {
      const node = cy.$id("a");
      return [node.selected(), node.locked(), node.grabbable()];
    };
    expect(state()).toEqual([true, true, false]);

    setOn(false);
    flush();
    expect(state()).toEqual([false, false, true]);
  });

  test("a locked node follows its declared position", () => {
    const [x, setX] = createSignal(1);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Cytoscape.Node id="a" locked position={{ x: x(), y: 0 }} />
      </Graph>
    ));

    setX(80);
    flush();

    expect(cy.$id("a").position("x")).toBe(80);
    expect(cy.$id("a").locked()).toBe(true);
  });

  test("style and scratch are set and removed by field", () => {
    const [on, setOn] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} stylesheet={[{ selector: "node", style: { width: 20 } }]}>
        <Cytoscape.Node
          id="a"
          style={on() ? { width: 50, height: 60 } : { height: 70 }}
          scratch={on() ? { _mine: 1 } : { _other: 2 }}
        />
      </Graph>
    ));
    const node = cy.$id("a");
    expect([node.style("width"), node.style("height")]).toEqual(["50px", "60px"]);
    expect(node.scratch()).toEqual({ _mine: 1 });

    setOn(false);
    flush();
    expect([node.style("width"), node.style("height")]).toEqual(["20px", "70px"]);
    expect(node.scratch()).toEqual({ _other: 2 });
  });
});
