import { isServer } from "@solidjs/web";
import type cytoscape from "cytoscape";
import {
  type Accessor,
  createEffect,
  createMemo,
  createRoot,
  onCleanup,
  type Owner,
  runWithOwner,
} from "solid-js";

import { type ElementSource, readElement, sameElement } from "./element";
import type { Graph } from "./graph";
import { throwToBoundary } from "./utils";

let generated = 0;

/**
 * Declares one element for as long as the current owner lives. While the element's data has never
 * loaded it is not declared, and the rest of the graph does not wait for it.
 *
 * The element is read where it is declared, and handed to the graph from `scope`: an effect in
 * place would be held back with everything else under a `<Loading>` whose content waits, and each
 * part of a graph that arrives on its own costs a layout and a draw.
 *
 * @param listGroup - See {@link readElement}
 */
export const createElement = (
  graph: Graph,
  scope: Owner,
  source: Accessor<ElementSource>,
  listGroup?: cytoscape.ElementGroup,
): void => {
  const token = {};
  const fallbackId = `solid-cytoscape-edge-${++generated}`;
  const read = () => readElement(source(), fallbackId, listGroup);
  // The server has no first-load window: it waits for the data, and streams it to the client.
  const spec = isServer
    ? read
    : createMemo(read, {
        // Outside the hydration id scheme: the server has no such memo.
        transparent: true,
        equals: sameElement,
      });

  const dispose = runWithOwner(scope, () =>
    createRoot((dispose) => {
      createEffect(spec, {
        effect: (next) => graph.declare(token, next),
        error: throwToBoundary,
      });
      return dispose;
    }),
  );
  onCleanup(() => {
    dispose();
    graph.release(token);
  });
};
