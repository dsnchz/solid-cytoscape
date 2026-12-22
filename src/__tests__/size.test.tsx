import type cytoscape from "cytoscape";
import { createSignal, flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { Cytoscape } from "../index";
import { mount } from "./harness";

/**
 * Graphs that are rendered, not headless: what they do depends on the size of their container.
 * jsdom has no canvas and lays nothing out, so the canvas draws nothing here and the test says how
 * large elements are.
 */
let size = { width: 0, height: 0 };
const observers = new Map<object, () => void>();

/** Gives every element another size, and tells the observers, as a browser does before it paints. */
const resize = (width: number, height: number) => {
  size = { width, height };
  for (const notify of [...observers.values()]) notify();
};

beforeEach(() => {
  size = { width: 0, height: 0 };
  observers.clear();
  const canvas = new Proxy(
    {},
    {
      get: (_, key) => (key === "measureText" ? () => ({ width: 0 }) : () => undefined),
      set: () => true,
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as never);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.height);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly notify: () => void) {}
      observe() {
        observers.set(this, this.notify);
      }
      disconnect() {
        observers.delete(this);
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const setup = () => {
  const layouts: string[] = [];
  const [name, setName] = createSignal<"circle" | "grid">("circle");
  const { cy, unmount } = mount((onCreate) => (
    <Cytoscape
      onCreate={(created: cytoscape.Core) => {
        onCreate(created);
        created.on("layoutstart", () => layouts.push(`${created.width()}x${created.height()}`));
      }}
      layout={{ name: name() }}
    >
      <Cytoscape.Node id="a" />
      <Cytoscape.Node id="b" />
    </Cytoscape>
  ));
  return { cy, layouts, setName, unmount };
};

test("a graph without a size is laid out once it gets one", () => {
  const { cy, layouts, setName } = setup();
  expect(cy.nodes().length).toBe(2);
  setName("grid");
  flush();
  expect(layouts).toEqual([]);

  resize(400, 0);
  expect(layouts).toEqual([]);

  // Once, however many layouts were due, and for the size it has now.
  resize(400, 300);
  expect(layouts).toEqual(["400x300"]);
  expect(cy.$id("a").position()).not.toEqual(cy.$id("b").position());

  // Another size is no reason to move the nodes.
  resize(800, 600);
  expect(layouts).toEqual(["400x300"]);
});

test("a graph that gets its size right after it is created is laid out for that size", () => {
  // As in a retry of <Errored>: created in a container that is put into the document a moment later.
  const layouts: string[] = [];
  mount((onCreate) => (
    <Cytoscape
      elements={[{ data: { id: "a" } }]}
      onCreate={(created) => {
        onCreate(created);
        expect(created.width()).toBe(0);
        size = { width: 400, height: 300 };
        created.on("layoutstart", () => layouts.push(`${created.width()}x${created.height()}`));
      }}
    />
  ));

  expect(layouts).toEqual(["400x300"]);
});

test("a graph that goes before it gets a size leaves nothing behind", () => {
  const { layouts, unmount } = setup();

  unmount();
  resize(400, 300);

  expect(observers.size).toBe(0);
  expect(layouts).toEqual([]);
});
