# @dschz/solid-cytoscape

[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![npm](https://img.shields.io/npm/v/@dschz/solid-cytoscape?color=blue)](https://www.npmjs.com/package/@dschz/solid-cytoscape)
[![JSR](https://jsr.io/badges/@dschz/solid-cytoscape/score)](https://jsr.io/@dschz/solid-cytoscape)
[![CI](https://github.com/dsnchz/solid-cytoscape/actions/workflows/ci.yaml/badge.svg)](https://github.com/dsnchz/solid-cytoscape/actions/workflows/ci.yaml)

[Cytoscape.js](https://js.cytoscape.org) graphs for [SolidJS](https://solidjs.com) 2.0: declarative, and
fine-grained down to the single node and edge.

- **Nodes and edges as components**, or as a list, a store or a projection. Or all of them together.
- **One change, one element.** Every element is tracked on its own. Nothing diffs the graph.
- **Events both ways**: handlers on the graph and on elements, and graph state as Solid accessors.
- **Async-ready and server-ready**: elements can come from a promise, and the markup hydrates.
- Any Cytoscape extension works, and the instance is always within reach.

## Installation

```bash
npm install @dschz/solid-cytoscape cytoscape solid-js @solidjs/web
```

Needs `solid-js` 2.0 and `cytoscape` 3.31.1 or later.

## Quick start

```tsx
import { Cytoscape } from "@dschz/solid-cytoscape";
import { createSignal, For } from "solid-js";

const App = () => {
  const [people, setPeople] = createSignal(["Ann", "Bob"]);

  return (
    <>
      <button onClick={() => setPeople((all) => [...all, `Guest ${all.length}`])}>Invite</button>
      <Cytoscape
        style={{ height: "400px" }}
        layout={{ name: "circle" }}
        stylesheet={[{ selector: "node", style: { label: "data(label)" } }]}
      >
        <Cytoscape.Node id="host" data={{ label: "Host" }} />
        <For each={people()}>
          {(name) => (
            <>
              <Cytoscape.Node id={name} data={{ label: name }} />
              <Cytoscape.Edge source="host" target={name} />
            </>
          )}
        </For>
      </Cytoscape>
    </>
  );
};
```

The graph fills its element, so **give that a height** (`style` or `class`).

## Elements

### As components

`<Cytoscape.Node>` and `<Cytoscape.Edge>` go anywhere inside `<Cytoscape>`, in any order, under `<For>`,
`<Show>` or components of your own. A node inside another node is its child in the graph:

```tsx
<Cytoscape.Node id="team" data={{ label: "Team" }}>
  <Cytoscape.Node id="ann" selected={current() === "ann"} />
</Cytoscape.Node>
```

| Prop                                                              | On   |                                                  |
| ----------------------------------------------------------------- | ---- | ------------------------------------------------ |
| `id`                                                              | both | Required for a node, generated for an edge       |
| `source`, `target`                                                | edge | Ids of the nodes it connects                     |
| `data`                                                            | both | For the stylesheet, selectors and layouts        |
| `classes`                                                         | both | A string or a list                               |
| `position`, `parent`, `locked`, `grabbable`, `pannable`, children | node | See [Cytoscape's notation][notation]             |
| `selected`, `selectable`, `style`, `scratch`                      | both | See [Cytoscape's notation][notation]             |
| `events`                                                          | both | Handlers for this element, see [Events](#events) |

[notation]: https://js.cytoscape.org/#notation/elements-json

### As a list, a store or a projection

`elements` takes Cytoscape's own JSON: a flat list, or `{ nodes, edges }`. Every element in it is tracked on
its own, so in a store a written field updates one element:

```tsx
const [graph, setGraph] = createStore({
  nodes: [{ data: { id: "a", load: 0 } }, { data: { id: "b", load: 0 } }],
  edges: [{ data: { id: "ab", source: "a", target: "b" } }],
});

<Cytoscape elements={graph} />;

setGraph((g) => {
  g.nodes[0].data.load = 80; // patches node "a", and reads nothing else
});
```

A projection does the same for data that arrives whole, such as a poll or a stream. `reconcile` finds what
differs, and only that reaches the graph:

```tsx
const graph = createProjection(
  (draft) => {
    reconcile(snapshot().nodes, "id")(draft.nodes);
  },
  { nodes: [] },
);
```

Plain immutable lists work as well: elements are matched by id, and equal ones are left alone.

### What you can rely on

- **Props win when they change, and only then.** If the user drags a node, it stays there until its
  `position` prop changes. The same goes for selection, zoom, pan, and classes added by hand.
- **An edge is shown while both its nodes exist.** Until then it waits, without an error, and it comes back
  with its node. The same goes for a node and its `parent`.
- **Removing a compound node keeps its declared children.** (Cytoscape alone removes them too.)
- **A field that is gone from `data` is removed** from the element.
- **Your objects are never written to.** Cytoscape gets copies.
- **Elements you add with `cy.add()` are left alone**, and edges can connect to them.

## Layout

`layout` takes the options of any [Cytoscape layout](https://js.cytoscape.org/#layouts). It runs at the start,
when it changes, and when the graph's structure does: an element added, removed, or moved to another parent,
source or target. It does not run for a change of data, classes, style or zoom.

- `relayout={false}` stops it from running for changes of structure.
- With a `zoom` or `pan` prop, layouts default to `fit: false`, so they don't undo it.
- Without a `layout`, nodes are placed in a grid, unless any of them has a `position`.

Extensions are registered as always:

```tsx
import cytoscape from "cytoscape";
import dagre from "cytoscape-dagre";

cytoscape.use(dagre);

<Cytoscape layout={{ name: "dagre" }} />;
```

## Events

`events` maps event names to handlers. On the graph, a selector after the name limits a handler to the
elements that match it:

```tsx
<Cytoscape
  events={{
    tap: (event) => console.log("anywhere", event.position),
    "tap node": (event) => open(event.target.id()),
    "mouseover edge.weak": (event) => event.target.addClass("hover"),
    layoutstop: () => setReady(true),
  }}
>
  <Cytoscape.Node id="a" events={{ dragfree: (event) => save(event.target.position()) }} />
</Cytoscape>
```

Any [Cytoscape event](https://js.cytoscape.org/#events) goes, those of extensions included. One name per key.

**Handlers do not hear what your props do.** Cytoscape emits `select` whether the user clicked or a
`selected` prop changed; here a handler hears the first, not the second. So writing state back is safe:

```tsx
<Cytoscape
  events={{
    "select node": (event) => setSelected(event.target.id()),
    "unselect node": () => setSelected(undefined),
  }}
>
  <For each={ids()}>{(id) => <Cytoscape.Node id={id} selected={selected() === id} />}</For>
</Cytoscape>
```

Listeners added with `cy.on()` hear everything.

### Graph state as accessors

`useCytoscapeState(events, read)` is the other direction: it reads something from the graph, and reads it again
after any of the events. Anything inside `<Cytoscape>` that is not a node or an edge is rendered in a layer
above the graph, so this is all an HTML tooltip needs:

```tsx
import { Cytoscape, useCytoscapeState } from "@dschz/solid-cytoscape";

const Tooltip = () => {
  const at = useCytoscapeState("select unselect remove position pan zoom resize", (cy) => {
    const node = cy.$("node:selected").first();
    return node.nonempty() ? { label: node.data("label"), ...node.renderedPosition() } : undefined;
  });

  return (
    <Show when={at()}>
      {(at) => (
        <div style={{ position: "absolute", left: `${at().x}px`, top: `${at().y}px` }}>
          {at().label}
        </div>
      )}
    </Show>
  );
};

<Cytoscape elements={graph}>
  <Tooltip />
</Cytoscape>;
```

The layer lets the pointer through (`pointer-events: none`); give buttons in it `pointer-events: auto`.

## The instance

`onCreate` gets the Cytoscape instance once, with its first elements in it and before the first layout. Inside
the graph, `useCytoscape()` returns an accessor for it:

```tsx
const FitButton = () => {
  const cy = useCytoscape();
  return (
    <button style={{ "pointer-events": "auto" }} onClick={() => cy().fit()}>
      Fit
    </button>
  );
};
```

The accessor waits for the instance (Solid 2's async model), so it is never `undefined`.

## Props of `<Cytoscape>`

| Prop                             |                                                                          |
| -------------------------------- | ------------------------------------------------------------------------ |
| `elements`, `children`           | The graph, see [Elements](#elements)                                     |
| `stylesheet`                     | Cytoscape's `style` option                                               |
| `layout`, `relayout`             | See [Layout](#layout)                                                    |
| `events`                         | See [Events](#events)                                                    |
| `onCreate`                       | See [The instance](#the-instance)                                        |
| `ref`, `id`, `class`, `style`    | For the outer `div.solid-cytoscape`                                      |
| `zoom`, `pan`                    | Applied when they change; the user can still zoom and pan                |
| `minZoom`, `maxZoom`, `autolock` | Followed, as are the other options Cytoscape has a setter for            |
| Every other `cytoscape()` option | Read once: `wheelSensitivity`, `renderer`, `headless`, `pixelRatio`, ... |

An option that becomes `undefined` keeps its last value.

## Async data and errors

```tsx
const graph = createMemo(() => fetchGraph(id()));

<Errored fallback={(error, retry) => <button onClick={retry}>Retry</button>}>
  <Cytoscape elements={graph()} />
</Errored>;
```

While the elements first load, the graph is there and empty but for what else is declared. During a refetch the
previous elements stay. A rejected load goes to the nearest `<Errored>`. On the server the element is rendered
without a graph; `renderToStream` waits for async elements and sends them along.

## Performance

Writing one field of one node, and writing 1% of the nodes, up to the point where Cytoscape is up to date.
Median milliseconds in Chromium with production builds, for 10,000 nodes and 15,000 edges:

|                                            | Mount | 1 write | 100 writes |
| ------------------------------------------ | ----: | ------: | ---------: |
| `elements` from a store                    |   262 |   < 0.1 |        0.4 |
| `<Cytoscape.Node>` and `<Cytoscape.Edge>`  |   248 |   < 0.1 |        0.3 |
| `elements` from a signal, new list         |   173 |     0.2 |        0.7 |
| The diff of `react-cytoscapejs` 2.0, alone |   160 |     7.2 |        7.5 |

The last row is that library's `patch()` without React's own rendering. Tracking every element costs time at the
start, and makes updates independent of the size of the graph. However many elements an update touches, they are
applied in one batch, and the canvas is drawn once (twice if the layout runs), as with Cytoscape by hand.

## License

MIT
