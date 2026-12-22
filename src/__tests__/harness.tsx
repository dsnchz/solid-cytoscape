import { render } from "@solidjs/testing-library";
import type { JSX } from "@solidjs/web";
import type cytoscape from "cytoscape";
import { Errored, flush } from "solid-js";

import { Cytoscape } from "../index";
import type { CytoscapeProps } from "../types";

type GraphProps = CytoscapeProps & { readonly children?: JSX.Element };

/** A graph over the real Cytoscape. jsdom has no canvas, so it is headless, with styles on. */
export const Graph = (props: GraphProps) => <Cytoscape headless styleEnabled {...props} />;

/** Renders `ui`, which hands its instance to `onCreate`, and returns that instance. */
export const mount = (ui: (onCreate: (cy: cytoscape.Core) => void) => JSX.Element) => {
  let cy: cytoscape.Core | undefined;
  const result = render(() => ui((created) => (cy = created)));
  flush();
  if (!cy) throw new Error("The graph was not created");
  return { ...result, cy };
};

export const ids = (elements: { map: <T>(fn: (element: { id: () => string }) => T) => T[] }) =>
  elements.map((element) => element.id()).sort();

/** The id of the compound node a node is in. */
export const parentOf = (cy: cytoscape.Core, id: string) => ids(cy.$id(id).parent())[0];

/** Counts what happens to the elements of a graph from here on, as `"event id"`. */
export const record = (cy: cytoscape.Core, events = "add remove data move position style") => {
  const log: string[] = [];
  cy.on(events, "*", (event) => log.push(`${event.type} ${event.target.id()}`));
  return log;
};

/** The message of the error that rendering `ui` throws, as the nearest `<Errored>` gets it. */
export const messageOf = (ui: () => JSX.Element) => {
  const { container } = render(() => (
    <Errored fallback={(error) => <>{(error() as Error).message}</>}>{ui()}</Errored>
  ));
  flush();
  return container.textContent;
};
