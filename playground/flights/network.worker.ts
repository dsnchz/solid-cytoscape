import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";

import { AIRPORTS, crossroads, ROUTES } from "./atlas";

export type Findings =
  | { readonly positions: Record<string, cytoscape.Position> }
  | { readonly crossroads: Record<string, number> };

const tell = (findings: Findings) => postMessage(findings);

// A force-directed layout of a network this size takes a second or two, and so does counting all
// shortest ways. Cytoscape runs without a page as well, so it does both here, and the first page
// goes on at full speed.
cytoscape.use(fcose);

const cy = cytoscape({
  headless: true,
  styleEnabled: true,
  style: [{ selector: "node", style: { width: 9, height: 9 } }],
  elements: [
    // From where they are on the map, so that the network keeps the shape of the world.
    ...AIRPORTS.map(({ id, place }) => ({ data: { id }, position: { ...place } })),
    ...ROUTES.map(({ source, target }) => ({ data: { source, target } })),
  ],
  layout: { name: "preset" },
});
cy.layout({
  name: "fcose",
  animate: false,
  randomize: false,
  numIter: 900,
  nodeRepulsion: 5200,
  idealEdgeLength: 42,
  edgeElasticity: 0.25,
  gravity: 0.5,
} as cytoscape.LayoutOptions).run();

tell({ positions: Object.fromEntries(cy.nodes().map((n) => [n.id(), { ...n.position() }])) });
tell({ crossroads: crossroads() });
