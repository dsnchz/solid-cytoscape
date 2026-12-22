import { render, waitFor } from "@solidjs/testing-library";
import cytoscape from "cytoscape";
import {
  createMemo,
  createSignal,
  createStore,
  Errored,
  flush,
  Loading,
  type ParentProps,
  Show,
  untrack,
} from "solid-js";
import { describe, expect, test, vi } from "vitest";

import { Cytoscape, useCytoscape, useCytoscapeState } from "../index";
import type { GraphElements } from "../types";
import { Graph, ids, messageOf, mount } from "./harness";

const PAIR = [{ data: { id: "a" } }, { data: { id: "b" } }];

/** Counts layout runs, through the event every layout emits when it starts. */
const countLayouts = (cy: cytoscape.Core) => {
  const names: string[] = [];
  cy.on("layoutstart", (event) => {
    names.push((event as unknown as { layout: { options: { name: string } } }).layout.options.name);
  });
  return names;
};

describe("the instance", () => {
  test("onCreate gets it once, with its elements, before the layout", () => {
    const seen: { elements: string[]; layouts: string[] }[] = [];
    const [n, setN] = createSignal(0);
    mount((onCreate) => (
      <Graph
        elements={[{ data: { id: "a", n: n() } }]}
        layout={{ name: "circle" }}
        onCreate={(cy) => {
          onCreate(cy);
          seen.push({ elements: ids(cy.elements()), layouts: countLayouts(cy) });
        }}
      />
    ));
    setN(1);
    flush();

    expect(seen).toEqual([{ elements: ["a"], layouts: ["circle"] }]);
  });

  test("is destroyed with the component, after stopping the layout", () => {
    const { cy, unmount } = mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR}>
        <Cytoscape.Node id="c" />
      </Graph>
    ));
    const stopped = vi.fn();
    cy.on("layoutstop", stopped);

    unmount();
    flush();

    expect(cy.destroyed()).toBe(true);
  });

  test("a layout that is still running is stopped when the graph goes", () => {
    const stop = vi.fn();
    // A layout that never ends by itself, as a simulation that runs until it is stopped.
    function Endless(this: { options: object }, options: object) {
      this.options = options;
    }
    Endless.prototype.run = function () {
      return this;
    };
    Endless.prototype.stop = stop;
    cytoscape("layout", "endless", Endless);
    const { unmount } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        elements={PAIR}
        layout={{ name: "endless" } as unknown as cytoscape.LayoutOptions}
      />
    ));
    expect(stop).not.toHaveBeenCalled();

    unmount();

    expect(stop).toHaveBeenCalledTimes(1);
  });

  test("useCytoscape waits for it, and content is rendered above the graph", () => {
    const Count = () => {
      const cy = useCytoscape();
      return <output>{cy().zoom()} zoom</output>;
    };
    const { container } = mount((onCreate) => (
      <Graph onCreate={onCreate} zoom={2}>
        <Cytoscape.Node id="a" />
        <Count />
      </Graph>
    ));

    expect(container.querySelector(".solid-cytoscape-overlay output")).toHaveTextContent("2 zoom");
  });

  test("useCytoscape throws outside a graph", () => {
    const Lost = () => {
      useCytoscape();
      return null;
    };
    expect(messageOf(() => <Lost />)).toBe(
      "[solid-cytoscape] useCytoscape() must be used inside <Cytoscape>.",
    );
  });

  test("id, class, style and ref go to the outer element", () => {
    let element: HTMLDivElement | undefined;
    const { container } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        ref={element}
        id="graph"
        class="mine"
        style={{ height: "300px" }}
      />
    ));

    const outer = container.querySelector<HTMLElement>("#graph")!;
    expect(outer).toBe(element);
    expect(outer.className).toBe("solid-cytoscape mine");
    expect(outer.style.height).toBe("300px");
    expect(outer.style.position).toBe("relative");
  });

  test("role, aria-* and data-* go to the outer element, and are followed", () => {
    const [label, setLabel] = createSignal("Two services");
    const { container, cy } = mount((onCreate) => (
      <Graph
        role="img"
        aria-label={label()}
        data-testid="services"
        data={{ owner: "ops" }}
        onCreate={onCreate}
      />
    ));
    const outer = container.querySelector(".solid-cytoscape")!;

    expect(outer.getAttribute("role")).toBe("img");
    expect(outer.getAttribute("aria-label")).toBe("Two services");
    expect(outer.getAttribute("data-testid")).toBe("services");
    // `data` is an option of Cytoscape: the graph's own data.
    expect(cy.data("owner")).toBe("ops");
    expect(outer.hasAttribute("data")).toBe(false);

    setLabel("Three services");
    flush();
    expect(outer.getAttribute("aria-label")).toBe("Three services");
  });
});

describe("options", () => {
  test("the viewport and interaction options are applied, and followed", () => {
    const [zoom, setZoom] = createSignal(1.5);
    const [panning, setPanning] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        zoom={zoom()}
        maxZoom={4}
        pan={{ x: 10, y: 20 }}
        userPanningEnabled={panning()}
      />
    ));
    expect([cy.zoom(), cy.maxZoom(), cy.pan(), cy.userPanningEnabled()]).toEqual([
      1.5,
      4,
      { x: 10, y: 20 },
      false,
    ]);

    cy.pan({ x: 99, y: 99 });
    setZoom(3);
    setPanning(true);
    flush();

    expect([cy.zoom(), cy.userPanningEnabled()]).toEqual([3, true]);
  });

  test("zoom and pan are applied when they change, not whenever another option does", () => {
    const [locked, setLocked] = createSignal(false);
    const [x, setX] = createSignal(10);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} zoom={2} pan={{ x: x(), y: 20 }} autolock={locked()} />
    ));
    cy.zoom(3);
    cy.pan({ x: 99, y: 99 });

    setLocked(true);
    flush();
    expect(cy.autolock()).toBe(true);
    expect(cy.zoom()).toBe(3);
    expect(cy.pan()).toEqual({ x: 99, y: 99 });

    setX(30);
    flush();
    expect(cy.zoom()).toBe(3);
    expect(cy.pan()).toEqual({ x: 30, y: 20 });
  });

  test("options held in a store follow a write to one of their fields, each on its own", () => {
    const [state, setState] = createStore({
      stylesheet: [{ selector: "node", style: { width: 10 } }],
      layout: { name: "circle", radius: 50 },
      pan: { x: 1, y: 1 },
      events: { tap: () => heard.push("first") },
    });
    const heard: string[] = [];
    let layouts: string[] = [];
    const { cy } = mount((onCreate) => (
      <Graph
        elements={PAIR}
        stylesheet={state.stylesheet}
        layout={state.layout}
        pan={state.pan}
        events={state.events}
        onCreate={(created) => {
          layouts = countLayouts(created);
          onCreate(created);
        }}
      />
    ));
    const distance = () => cy.$id("a").position("y") - cy.$id("b").position("y");
    const before = Math.abs(distance());

    setState((s) => {
      s.stylesheet[0]!.style.width = 40;
    });
    flush();
    expect(cy.$id("a").width()).toBe(40);

    setState((s) => {
      s.pan.x = 77;
    });
    flush();
    expect(cy.pan()).toEqual({ x: 77, y: 1 });

    setState((s) => {
      s.events.tap = () => heard.push("second");
    });
    flush();
    cy.emit("tap");
    expect(heard).toEqual(["second"]);

    // None of these is a reason to lay the graph out again; a field of the layout is.
    expect(layouts).toEqual(["circle"]);
    setState((s) => {
      s.layout.radius = 90;
    });
    flush();
    expect(layouts).toEqual(["circle", "circle"]);
    expect([before, Math.abs(distance())]).toEqual([100, 180]);
  });

  test("a new stylesheet replaces the previous one", () => {
    const [wide, setWide] = createSignal(true);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        elements={PAIR}
        stylesheet={[{ selector: "node", style: wide() ? { width: 90 } : { height: 40 } }]}
      />
    ));
    expect(cy.$id("a").style("width")).toBe("90px");

    setWide(false);
    flush();

    expect(cy.$id("a").style("width")).toBe("30px");
    expect(cy.$id("a").style("height")).toBe("40px");
  });
});

describe("layout", () => {
  test("runs for a change of structure or of the layout, and for nothing else", () => {
    const [elements, setElements] = createSignal<GraphElements>(PAIR);
    const [name, setName] = createSignal<"circle" | "grid">("circle");
    const [zoom, setZoom] = createSignal(1);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        elements={elements()}
        zoom={zoom()}
        // Inline objects: new on every read, but only read again for their own signals.
        layout={{ name: name() }}
        stylesheet={[{ selector: "node", style: { width: 10 } }]}
      />
    ));
    const layouts = countLayouts(cy);

    setElements([{ data: { id: "a", label: "changed" }, classes: "x" }, { data: { id: "b" } }]);
    setZoom(2);
    flush();
    expect(layouts).toEqual([]);

    setElements([...PAIR, { data: { id: "c" } }]);
    flush();
    expect(layouts).toEqual(["circle"]);

    setName("grid");
    flush();
    expect(layouts).toEqual(["circle", "grid"]);
  });

  test("relayout={false} leaves the graph where it is", () => {
    const [elements, setElements] = createSignal<GraphElements>(PAIR);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        elements={elements()}
        layout={{ name: "circle" }}
        relayout={false}
      />
    ));
    const layouts = countLayouts(cy);

    setElements([...PAIR, { data: { id: "c" } }]);
    flush();

    expect(ids(cy.nodes())).toEqual(["a", "b", "c"]);
    expect(layouts).toEqual([]);
  });

  test("without one, nodes are spread over a grid unless they say where they are", () => {
    const layouts: string[][] = [];
    const watch = (cy: cytoscape.Core) => layouts.push(countLayouts(cy));
    render(() => <Graph onCreate={watch} elements={PAIR} />);
    render(() => (
      <Graph onCreate={watch} elements={[{ data: { id: "a" }, position: { x: 7, y: 7 } }]} />
    ));
    flush();

    expect(layouts).toEqual([["grid"], []]);
  });

  test("fits the viewport to the graph, unless a zoom or pan was asked for", () => {
    // jsdom lays nothing out: without a size there is nothing to fit to.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
    const layout = { name: "circle", boundingBox: { x1: 0, y1: 0, w: 100, h: 100 } } as const;

    const fitted = mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR} layout={layout} />
    ));
    const placed = mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR} layout={layout} zoom={1.25} />
    ));
    vi.restoreAllMocks();

    expect(fitted.cy.zoom()).toBeGreaterThan(2);
    expect(placed.cy.zoom()).toBe(1.25);
  });

  test("runs once at the start, with content that waits for the instance or for data", async () => {
    const layouts: number[] = [];
    let cy: cytoscape.Core | undefined;
    const request = Promise.withResolvers<string>();
    const Waiting = () => {
      const count = useCytoscapeState("add remove", (cy) => cy.nodes().length);
      return <output>{count()} nodes</output>;
    };
    const App = () => {
      const legend = createMemo(() => request.promise);
      return (
        <Graph
          elements={PAIR}
          layout={{ name: "circle" }}
          onCreate={(created) => {
            cy = created;
            created.on("layoutstart", () => layouts.push(created.nodes().length));
          }}
        >
          <Cytoscape.Node id="c" />
          <Waiting />
          <p>{legend()}</p>
        </Graph>
      );
    };
    const { container } = render(() => <App />);
    flush();

    // Every node was there from the start: one layout, over all of them.
    expect(ids(cy!.nodes())).toEqual(["a", "b", "c"]);
    expect(layouts).toEqual([3]);

    request.resolve("Legend");
    await waitFor(() => expect(container).toHaveTextContent("3 nodesLegend"));
    expect(layouts).toEqual([3]);
  });
});

describe("events", () => {
  test("by name and selector, on the graph and on elements", () => {
    const log: string[] = [];
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        events={{
          tap: () => log.push("graph"),
          "tap node.big": (event) => log.push(`big ${event.target.id()}`),
        }}
      >
        <Cytoscape.Node id="a" classes="big" events={{ tap: () => log.push("own a") }} />
        <Cytoscape.Node id="b" />
        <Cytoscape.Edge id="ab" source="a" target="b" events={{ tap: () => log.push("own ab") }} />
      </Graph>
    ));

    cy.$id("a").emit("tap");
    cy.$id("b").emit("tap");
    cy.$id("ab").emit("tap");

    expect(log).toEqual(["own a", "graph", "big a", "graph", "own ab", "graph"]);
  });

  test("handlers get the extra arguments that extensions emit", () => {
    const log: unknown[] = [];
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        // As cytoscape-edgehandles does when the user has drawn an edge.
        events={{ ehcomplete: (event, source, target) => log.push([event.type, source, target]) }}
      >
        <Cytoscape.Node id="a" events={{ custom: (_event, extra) => log.push(extra) }} />
      </Graph>
    ));

    cy.emit("ehcomplete", ["from", "to"]);
    cy.$id("a").emit("custom", ["extra"]);

    expect(log).toEqual([["ehcomplete", "from", "to"], "extra"]);
  });

  test("an event goes from the element to its compound node to the graph, until stopped", () => {
    const log: string[] = [];
    const [stop, setStop] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        events={{
          tap: (event) => log.push(event.target === event.cy ? "background" : "graph"),
          "tap node": (event) => log.push(`node ${event.target.id()}`),
        }}
      >
        <Cytoscape.Node id="group" events={{ tap: (e) => log.push(`group: ${e.target.id()}`) }}>
          <Cytoscape.Node
            id="a"
            events={{
              tap: (event) => {
                log.push("own");
                if (stop()) event.stopPropagation();
              },
            }}
          />
        </Cytoscape.Node>
      </Graph>
    ));
    const during = (act: () => void) => {
      log.length = 0;
      act();
      return [...log];
    };

    // The target stays the element it happened to, also for the compound node's handler.
    expect(during(() => cy.$id("a").emit("tap"))).toEqual(["own", "group: a", "graph", "node a"]);
    expect(during(() => cy.emit("tap"))).toEqual(["background"]);

    setStop(true);
    flush();
    expect(during(() => cy.$id("a").emit("tap"))).toEqual(["own"]);
  });

  test("a handler can come and go", () => {
    const log: string[] = [];
    const [on, setOn] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} events={{ tap: on() ? () => log.push("tap") : undefined }}>
        <Cytoscape.Node id="a" events={{ tap: on() ? () => log.push("own") : undefined }} />
      </Graph>
    ));
    const tap = (enabled: boolean) => {
      setOn(enabled);
      flush();
      log.length = 0;
      cy.$id("a").emit("tap");
      return [...log];
    };

    expect(tap(false)).toEqual([]);
    expect(tap(true)).toEqual(["own", "tap"]);
    expect(tap(false)).toEqual([]);
  });

  test("a changed handler replaces the previous one", () => {
    const log: string[] = [];
    const [name, setName] = createSignal("first");
    const handler = () => {
      const initialName = name();
      return () => log.push(initialName);
    };
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate} events={{ "tap node": handler() }}>
        <Cytoscape.Node id="a" events={{ tap: handler() }} />
      </Graph>
    ));

    setName("second");
    flush();
    cy.$id("a").emit("tap");

    expect(log).toEqual(["second", "second"]);
  });

  test("hears the first layout", () => {
    const stopped = vi.fn();
    mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR} events={{ layoutstop: stopped }} />
    ));

    expect(stopped).toHaveBeenCalledTimes(1);
  });

  test("handlers hear calls on the instance, and not what the props do", () => {
    const log: string[] = [];
    const [on, setOn] = createSignal(false);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        zoom={on() ? 2 : 1}
        events={{ select: () => log.push("select"), zoom: () => log.push("zoom") }}
      >
        <Cytoscape.Node id="a" selected={on()} events={{ select: () => log.push("own") }} />
      </Graph>
    ));

    setOn(true);
    flush();
    expect(cy.$id("a").selected()).toBe(true);
    expect(cy.zoom()).toBe(2);
    expect(log).toEqual([]);

    cy.$id("a").unselect().select();
    cy.zoom(3);
    expect(log).toEqual(["own", "select", "zoom"]);
  });

  test("a selection written back to the props settles", () => {
    const [selected, setSelected] = createSignal<string[]>([]);
    const { cy } = mount((onCreate) => (
      <Graph
        onCreate={onCreate}
        events={{
          "select node": (event) => setSelected((all) => [...all, event.target.id()]),
          "unselect node": (event) =>
            setSelected((all) => all.filter((id) => id !== event.target.id())),
        }}
      >
        <Cytoscape.Node id="a" selected={selected().includes("a")} />
        <Cytoscape.Node id="b" selected={selected().includes("b")} />
      </Graph>
    ));

    cy.$id("a").select();
    flush();
    expect(untrack(selected)).toEqual(["a"]);

    setSelected(["b"]);
    flush();
    expect(ids(cy.$(":selected"))).toEqual(["b"]);
    expect(untrack(selected)).toEqual(["b"]);
  });
});

describe("useCytoscapeState", () => {
  test("follows the graph, whoever changes it, and reads once for many events", () => {
    const [selected, setSelected] = createSignal(false);
    const reads: number[] = [];
    const Count = () => {
      const count = useCytoscapeState("select unselect", (cy) => {
        const { length } = cy.$(":selected");
        reads.push(length);
        return length;
      });
      return <output>{count()}</output>;
    };
    const { cy, container } = mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR}>
        <Cytoscape.Node id="c" selected={selected()} />
        <Count />
      </Graph>
    ));
    const output = container.querySelector("output")!;
    expect(output).toHaveTextContent("0");
    reads.length = 0;

    cy.nodes("#a, #b").select();
    flush();
    expect(output).toHaveTextContent("2");
    expect(reads).toEqual([2]);

    setSelected(true);
    flush();
    expect(output).toHaveTextContent("3");
  });

  test("`equals` tells whether a new value is a change", () => {
    let renders = 0;
    const Selected = () => {
      const selected = useCytoscapeState(
        "select unselect tap",
        (cy) => cy.$(":selected").map((element) => element.id()),
        { equals: (a, b) => a.join() === b.join() },
      );
      const text = createMemo(() => {
        renders++;
        return selected().join();
      });
      return <output>{text()}</output>;
    };
    const { cy, container } = mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR}>
        <Selected />
      </Graph>
    ));
    renders = 0;

    cy.$id("a").emit("tap");
    flush();
    expect(renders).toBe(0);

    cy.$id("a").select();
    flush();
    expect(renders).toBe(1);
    expect(container.querySelector("output")).toHaveTextContent("a");
  });

  test("never reads a graph without its first elements", () => {
    const reads: number[] = [];
    const Count = () => {
      const count = useCytoscapeState("add", (cy) => {
        reads.push(cy.nodes().length);
        return cy.nodes().length;
      });
      return <output>{count()}</output>;
    };
    mount((onCreate) => (
      <Graph onCreate={onCreate} elements={PAIR}>
        <Count />
      </Graph>
    ));

    expect(reads).toEqual([2]);
  });

  test("stops listening with its component", () => {
    const [shown, setShown] = createSignal(false);
    const Zoom = () => <output>{useCytoscapeState("zoom", (cy) => cy.zoom())()}</output>;
    const { cy } = mount((onCreate) => (
      <Graph onCreate={onCreate}>
        <Show when={shown()}>
          <Zoom />
        </Show>
      </Graph>
    ));
    const listeners = () =>
      (cy as unknown as { _private: { emitter: { listeners: unknown[] } } })._private.emitter
        .listeners.length;
    const before = listeners();

    setShown(true);
    flush();
    expect(listeners()).toBe(before + 1);

    setShown(false);
    flush();
    expect(listeners()).toBe(before);
  });
});

describe("async", () => {
  /** An async source whose requests the test settles by hand. */
  const createSource = <T,>() => {
    const requests: PromiseWithResolvers<T>[] = [];
    const [version, setVersion] = createSignal(0);
    const value = createMemo(() => {
      version();
      const request = Promise.withResolvers<T>();
      requests.push(request);
      return request.promise;
    });
    const refetch = () => {
      setVersion((n) => n + 1);
      flush();
    };
    return { value, refetch, current: () => requests.at(-1)! };
  };

  test("elements that load arrive in a graph that is already there, and stay for a refetch", async () => {
    let cy: cytoscape.Core | undefined;
    let source!: ReturnType<typeof createSource<GraphElements>>;
    const App = () => {
      source = createSource<GraphElements>();
      return (
        <Loading fallback="loading">
          <Graph onCreate={(created) => (cy = created)} elements={source.value()}>
            <Cytoscape.Node id="child" />
          </Graph>
        </Loading>
      );
    };
    const { container } = render(() => <App />);
    flush();
    expect(container).not.toHaveTextContent("loading");
    expect(ids(cy!.elements())).toEqual(["child"]);

    source.current().resolve(PAIR);
    await waitFor(() => expect(ids(cy!.elements())).toEqual(["a", "b", "child"]));

    source.refetch();
    expect(ids(cy!.elements())).toEqual(["a", "b", "child"]);
    source.current().resolve([{ data: { id: "b" } }]);
    await waitFor(() => expect(ids(cy!.elements())).toEqual(["b", "child"]));
  });

  test("while elements first load, the rest of the graph goes on updating", () => {
    const [label, setLabel] = createSignal("A");
    const { cy } = mount((onCreate) => {
      const source = createSource<GraphElements>();
      return (
        <Graph onCreate={onCreate} elements={source.value()}>
          <Cytoscape.Node id="a" data={{ label: label() }} />
        </Graph>
      );
    });

    setLabel("A2");
    flush();

    expect(cy.$id("a").data("label")).toBe("A2");
  });

  test("a node that loads holds back its edges, not the others", async () => {
    let source!: ReturnType<typeof createSource<string>>;
    const { cy } = mount((onCreate) => {
      source = createSource<string>();
      return (
        <Graph onCreate={onCreate}>
          <Cytoscape.Node id="a" />
          <Cytoscape.Node id="slow" data={{ label: source.value() }} />
          <Cytoscape.Edge id="e" source="a" target="slow" />
        </Graph>
      );
    });
    expect(ids(cy.elements())).toEqual(["a"]);

    source.current().resolve("loaded");
    await waitFor(() => expect(ids(cy.elements())).toEqual(["a", "e", "slow"]));
    expect(cy.$id("slow").data("label")).toBe("loaded");
  });

  test("an update that waits adds and removes elements when it lands", async () => {
    let cy!: cytoscape.Core;
    const [id, setId] = createSignal(1);
    let request!: PromiseWithResolvers<string>;
    const App = () => {
      const title = createMemo(() => {
        id();
        request = Promise.withResolvers<string>();
        return request.promise;
      });
      return (
        <Loading fallback="loading">
          <h1>{title()}</h1>
          <Graph onCreate={(created) => (cy = created)}>
            <Show when={id() === 1} fallback={<Cytoscape.Node id="second" />}>
              <Cytoscape.Node id="first" />
            </Show>
          </Graph>
        </Loading>
      );
    };
    const { container } = render(() => <App />);
    flush();
    request.resolve("one");
    await waitFor(() => expect(container.querySelector("h1")).toHaveTextContent("one"));
    expect(ids(cy.nodes())).toEqual(["first"]);

    setId(2);
    flush();
    expect(ids(cy.nodes())).toEqual(["first"]);

    request.resolve("two");
    await waitFor(() => expect(container.querySelector("h1")).toHaveTextContent("two"));
    expect(ids(cy.nodes())).toEqual(["second"]);
  });

  test.each([
    ["the elements prop", (value: () => never) => <Graph elements={value()} />],
    [
      "a node",
      (value: () => never) => (
        <Graph>
          <Cytoscape.Node id="a" data={{ label: value() }} />
        </Graph>
      ),
    ],
  ])("a rejected load of %s reaches <Errored>", async (_name, graph) => {
    const Boundary = (props: ParentProps) => (
      <Errored fallback={(error) => <p>{(error() as Error).message}</p>}>{props.children}</Errored>
    );
    const App = () => {
      const failing = createMemo(() => Promise.reject<never>(new Error("no graph today")));
      return <Boundary>{graph(failing)}</Boundary>;
    };
    const { container } = render(() => <App />);

    await waitFor(() => expect(container).toHaveTextContent("no graph today"));
  });
});
