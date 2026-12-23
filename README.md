<p align="center">
  <img width="100%" src="https://assets.solidjs.com/banner?type=Ecosystem&background=tiles&project=solid-cytoscape" alt="solid-cytoscape">
</p>

# @dschz/solid-cytoscape

[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![SolidJS](https://img.shields.io/badge/solid--js-2.0.0+-blue)](https://github.com/solidjs/solid)
[![Cytoscape.js](https://img.shields.io/badge/cytoscape-3.31.1+-orange)](https://github.com/cytoscape/cytoscape.js)
[![npm](https://img.shields.io/npm/v/@dschz/solid-cytoscape?color=blue)](https://www.npmjs.com/package/@dschz/solid-cytoscape)
[![JSR](https://jsr.io/badges/@dschz/solid-cytoscape/score)](https://jsr.io/@dschz/solid-cytoscape)
[![CI](https://github.com/dsnchz/solid-cytoscape/actions/workflows/ci.yaml/badge.svg)](https://github.com/dsnchz/solid-cytoscape/actions/workflows/ci.yaml)

[Cytoscape.js](https://js.cytoscape.org) graphs for [SolidJS](https://solidjs.com) 2.0: declarative, and
fine-grained down to the single node and edge.

[![The world's flights as one graph, made with solid-cytoscape](https://raw.githubusercontent.com/dsnchz/solid-cytoscape/HEAD/assets/solid-cytoscape-playground.jpg)](https://dsnchz.github.io/solid-cytoscape/)

**[Try it live](https://dsnchz.github.io/solid-cytoscape/)**

Building with an AI agent? The package ships an [`llms.txt`](./llms.txt) cheatsheet
(`node_modules/@dschz/solid-cytoscape/llms.txt`): the rules, and how to do the common things.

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

| Prop                                                                      | On   |                                                                         |
| ------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------- |
| `id`                                                                      | both | Required for a node. For an edge the `id` in `data`, or a generated one |
| `source`, `target`                                                        | edge | Ids of the nodes it connects                                            |
| `data`                                                                    | both | For the stylesheet, selectors and layouts                               |
| `classes`                                                                 | both | A string or a list                                                      |
| `position`, `renderedPosition`, `parent`, `locked`, `grabbable`, children | node | See [Cytoscape's notation][notation]                                    |
| `selected`, `selectable`, `pannable`, `style`, `scratch`                  | both | See [Cytoscape's notation][notation]                                    |
| `events`                                                                  | both | Handlers for this element, see [Events](#events)                        |

[notation]: https://js.cytoscape.org/#notation/elements-json

A row can be passed as `data` whole: an `id` (for an edge) or `parent` in it counts where the component does not
say otherwise.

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

Both forms can express every graph that Cytoscape can, and the tests compare them with Cytoscape itself. They
differ in three ways:

- **Handlers for one element** are a prop of the components. For `elements`, select it in the graph's `events`:
  `"tap #ann"`.
- **A node needs an id.** Cytoscape generates one that is missing, but then a later list could not be matched.
- **New nodes go last**, wherever in the list or the JSX they are. A layout that goes by order (`grid`, `circle`)
  takes a `sort` function.

### Relational data

Rows map to the graph as they are: **one `<For>` per table**. A table of things makes nodes; a foreign key or a
join table makes edges.

```tsx
import { Cytoscape } from "@dschz/solid-cytoscape";
import { createStore, For } from "solid-js";

export const RelationalExample = () => {
  const [db] = createStore({
    customers: [
      { id: 1, name: "Ann" },
      { id: 2, name: "Bob" },
    ],
    orders: [
      { id: 1, customerId: 1, total: 40 },
      { id: 2, customerId: 2, total: 90 },
    ],
    products: [
      { sku: "tea", name: "Tea" },
      { sku: "jam", name: "Jam" },
    ],
    orderItems: [
      { orderId: 1, sku: "tea", quantity: 2 },
      { orderId: 2, sku: "tea", quantity: 1 },
      { orderId: 2, sku: "jam", quantity: 5 },
    ],
  });

  return (
    <Cytoscape
      style={{ height: "400px" }}
      layout={{ name: "breadthfirst", directed: true }}
      stylesheet={[
        { selector: "node", style: { label: "data(label)" } },
        { selector: ".order", style: { shape: "round-rectangle" } },
        { selector: ".item", style: { label: "data(quantity)" } },
      ]}
    >
      {/* A table of things: a node for each row. */}
      <For each={db.customers}>
        {(c) => <Cytoscape.Node id={`customer:${c.id}`} data={{ label: c.name }} />}
      </For>
      <For each={db.products}>
        {(p) => <Cytoscape.Node id={`product:${p.sku}`} data={{ label: p.name }} />}
      </For>

      {/* A foreign key: an edge next to its row's node. */}
      <For each={db.orders}>
        {(o) => (
          <>
            <Cytoscape.Node id={`order:${o.id}`} classes="order" data={{ label: `$${o.total}` }} />
            <Cytoscape.Edge source={`customer:${o.customerId}`} target={`order:${o.id}`} />
          </>
        )}
      </For>

      {/* A join table: an edge for each row, and its columns are the edge's data. */}
      <For each={db.orderItems}>
        {(item) => (
          <Cytoscape.Edge
            source={`order:${item.orderId}`}
            target={`product:${item.sku}`}
            classes="item"
            data={{ quantity: item.quantity }}
          />
        )}
      </For>
    </Cytoscape>
  );
};
```

Two things keep this from becoming a hassle:

- **Order does not matter.** An edge waits for its nodes, so it can be declared wherever the relation is
  known, and before the rows it points to have loaded.
- **Ids must be unique across the whole graph**, and rows of two tables often share a primary key. Prefix them
  with the table's name, as above. In a selector `:` needs escaping, so look such a node up with
  `cy.$id("order:1")` and select groups of them by class.

Which form fits depends on the shape of the data:

| Your data                                        | Write                                                    |
| ------------------------------------------------ | -------------------------------------------------------- |
| Tables, or `{ nodes, edges }` under other names  | One `<For>` per table, as above                          |
| A row that points to another of its own table    | The node, and a `<Show>` with the edge                   |
| Nested: orders with their items inside           | Nested `<For>`s: a node can turn up twice, see below     |
| An adjacency list, or anything that needs a loop | A `createMemo` that returns a list, passed as `elements` |
| Cytoscape's own JSON                             | `elements`, as it is                                     |

In nested data the same node often turns up in several places. Declare it in each: it is one node, there until
the last of them is gone. (If the declarations differ, the last one counts and you get a warning.)

```tsx
import { Cytoscape } from "@dschz/solid-cytoscape";
import { For } from "solid-js";

const ORDERS = [
  { id: "o1", items: [{ sku: "tea", name: "Tea" }] },
  {
    id: "o2",
    items: [
      { sku: "tea", name: "Tea" },
      { sku: "jam", name: "Jam" },
    ],
  },
];

export const NestedExample = () => (
  <Cytoscape style={{ height: "300px" }}>
    <For each={ORDERS}>
      {(order) => (
        <>
          <Cytoscape.Node id={order.id} />
          <For each={order.items}>
            {(item) => (
              <>
                <Cytoscape.Node id={item.sku} data={{ label: item.name }} />{" "}
                {/* "tea" twice: one node */}
                <Cytoscape.Edge source={order.id} target={item.sku} />
              </>
            )}
          </For>
        </>
      )}
    </For>
  </Cytoscape>
);
```

With `<For>` over a store, a changed field updates one element. A memo that builds a list runs again as a whole,
which is fine for most graphs: only the elements that differ reach Cytoscape.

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
- In a container without a size, such as a hidden tab, it waits until there is one.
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

Any [Cytoscape event](https://js.cytoscape.org/#events) goes, those of extensions included.

| Key                                       | Fires for                                                    |
| ----------------------------------------- | ------------------------------------------------------------ |
| `tap`                                     | Everything. `event.target === event.cy` means the background |
| `"tap node"`, `"tap edge"`                | Any node, any edge                                           |
| `"tap node.vip"`, `"tap node[load > 80]"` | Those that match right then, by class or by data             |
| `dbltap`, `cxttap`, `taphold`             | Double tap, right click (or two-finger tap), long press      |
| `"mouseover node"`, `"mouseout node"`     | Hover                                                        |
| `"dragfree node"`                         | Dropped after a drag: the moment to save its position        |
| `"select node"`, `"unselect node"`        | Selection by the user or by `cy`                             |
| `layoutstop`, `viewport`                  | A layout is done; the graph was panned or zoomed             |

A key is one event name and, after a space, any selector. Every key that matches fires. An element's own handlers
run first, then those of the compound node it is in, then the graph's, unless one calls
`event.stopPropagation()`. [llms.txt](llms.txt) has complete recipes: selection, hover, context menu, an editor,
extension events.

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

| Prop                               |                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------ |
| `elements`, `children`             | The graph, see [Elements](#elements)                                     |
| `stylesheet`                       | Cytoscape's `style` option                                               |
| `layout`, `relayout`               | See [Layout](#layout)                                                    |
| `events`                           | See [Events](#events)                                                    |
| `onCreate`                         | See [The instance](#the-instance)                                        |
| `ref`, `id`, `class`, `style`      | For the outer `div.solid-cytoscape`                                      |
| `role`, `aria-*`, `data-*`         | For the same element, see [Accessibility](#accessibility)                |
| `zoom`, `pan`                      | Applied when they change; the user can still zoom and pan                |
| `minZoom`, `autolock`, `data`, ... | Followed, as are the other options Cytoscape has a setter for            |
| Every other `cytoscape()` option   | Read once: `wheelSensitivity`, `renderer`, `headless`, `pixelRatio`, ... |

An option that becomes `undefined` keeps its last value.

`stylesheet`, `layout`, `events`, `data` and `pan` can be in a store as well: a write to one of their fields is applied.

## Async data and errors

```tsx
const graph = createMemo(() => fetchGraph(id()));

<Errored fallback={(error, retry) => <button onClick={retry}>Retry</button>}>
  <Cytoscape elements={graph()} />
</Errored>;
```

While the elements first load, the graph is there and empty but for what else is declared. During a refetch the
previous elements stay. A rejected load goes to the nearest `<Errored>`.

## Server rendering

The server renders the outer element, with its attributes and size, and the content above the graph. The graph is
drawn in the browser, inside that same element, once it is hydrated. Give the element a size, so that the page
does not shift.

- `renderToStream` waits for async elements and sends them to the browser with the page.
- Content that reads `useCytoscape()` or `useCytoscapeState()` waits for the instance, so it is rendered in the
  browser only. Handlers, `ref` and `onCreate` run there only too.
- `@solidjs/vite-plugin` compiles the library for the server through the package's `solid` export condition.

Without that condition (other server setups, or the JSR package) the prebuilt build is for the browser and cannot
be imported on a server. Put the graph in a module of its own and load it with `clientOnly`:

```tsx
import { clientOnly } from "@solidjs/web";

const ServiceMap = clientOnly(() => import("./ServiceMap"));

<ServiceMap fallback={<div style={{ height: "400px" }} />} />;
```

## Accessibility

Cytoscape draws on a canvas, which assistive technology cannot read. Say what the graph shows with `role` and
`aria-label`:

```tsx
import { Cytoscape } from "@dschz/solid-cytoscape";

export const AccessibleExample = () => (
  <Cytoscape
    role="img"
    aria-label="The order service calls the payment service"
    style={{ height: "300px" }}
  >
    <Cytoscape.Node id="orders" />
    <Cytoscape.Node id="payments" />
    <Cytoscape.Edge source="orders" target="payments" />
  </Cytoscape>
);
```

`role="img"` hides everything inside the element. With buttons or text above the graph, use `role="group"`. If the
graph is the only place its data are shown, offer them as text too, such as a list or a table.

## TypeScript

| Type                                      | Is                                                     |
| ----------------------------------------- | ------------------------------------------------------ |
| `CytoscapeProps`                          | Every prop of `<Cytoscape>`                            |
| `NodeProps<Data>`, `EdgeProps<Data>`      | The props of `<Cytoscape.Node>` and `<Cytoscape.Edge>` |
| `GraphElements`                           | What `elements` takes: a list, or `{ nodes, edges }`   |
| `GraphEvents`, `NodeEvents`, `EdgeEvents` | The `events` maps                                      |
| `CytoscapeEventName`                      | The names of Cytoscape's own events                    |

Everything else (`Core`, `StylesheetJson`, `LayoutOptions`, ...) comes from Cytoscape's own types. Name the type of
an element's data to have it checked:

```tsx
type Service = { label: string; load: number };

<Cytoscape.Node<Service> id="orders" data={{ label: "Orders", load: 0.4 }} />;
```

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

## Development

```bash
bun install
bun start # the playground, at http://localhost:3000
bun run test
bunx playwright install && bun run test:e2e # in Chromium, Firefox and WebKit
```

Contributions are welcome.

## License

MIT
