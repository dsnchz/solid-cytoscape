# @dschz/solid-cytoscape

## 1.0.1

### Patch Changes

- 167fc5c: The npm page shows the playground, the world's flight network, and the package is listed under more search terms (network graphs, knowledge graphs, graph layout, bioinformatics). No change to the code.

## 1.0.0

### Major Changes

- 0ed0599: First release: Cytoscape.js graphs for SolidJS 2.0. It requires `solid-js` ^2.0.0, `@solidjs/web` ^2.0.0 and `cytoscape` ^3.31.1 (all peer dependencies).

  - `<Cytoscape>` takes the graph as `elements` (Cytoscape's own JSON, a store or a projection), as `<Cytoscape.Node>` and `<Cytoscape.Edge>` children, or as both. Every element is tracked on its own, so a changed field updates one element.
  - `events` handles the graph's events by name and selector (`"tap node.vip"`), and those of one node or edge on its component. Handlers do not hear what the props themselves change.
  - `useCytoscape()` gives the instance, and `useCytoscapeState()` something read from it as an accessor.
  - Works with async data, server rendering and hydration.
