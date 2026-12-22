import type cytoscape from "cytoscape";
import type { Accessor } from "solid-js";

import { useCytoscapeState } from "../../src";

type Point = { readonly x: number; readonly y: number };

/** An edge on the screen: where it is at `t`, from 0 at its source to 1, and how long it is. */
export type Curve = { readonly at: (t: number) => Point; readonly length: number };

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const curveOf = (edge: cytoscape.EdgeSingular): Curve | undefined => {
  const from = edge.renderedSourceEndpoint();
  const to = edge.renderedTargetEndpoint();
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  // Two nodes in the same place have nothing between them.
  if (!Number.isFinite(length)) return undefined;
  // Not `renderedControlPoints()`: that throws for an edge that has none.
  const cy = edge.cy();
  const [zoom, pan] = [cy.zoom(), cy.pan()];
  const controls = ((edge.controlPoints() as Point[] | undefined) ?? []).map(({ x, y }) => ({
    x: x * zoom + pan.x,
    y: y * zoom + pan.y,
  }));
  if (controls.length === 0) {
    return {
      length,
      at: (t) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }),
    };
  }
  // Cytoscape draws a quadratic curve for each control point, from one middle to the next.
  const joints = [from, ...controls.slice(1).map((c, i) => middle(controls[i]!, c)), to];
  return {
    length,
    at: (t) => {
      const scaled = Math.min(Math.max(t, 0), 0.9999) * controls.length;
      const i = Math.floor(scaled);
      const u = scaled - i;
      const v = 1 - u;
      const [a, b, c] = [joints[i]!, controls[i]!, joints[i + 1]!];
      return {
        x: v * v * a.x + 2 * v * u * b.x + u * u * c.x,
        y: v * v * a.y + 2 * v * u * b.y + u * u * c.y,
      };
    },
  };
};

/**
 * Looks up the curves of edges, to draw something along them. There is a new lookup whenever the
 * graph moved, so what is drawn follows a dragged node or a running layout by itself. A curve is
 * worked out when it is first asked for: most edges carry nothing at any one time.
 */
export const useCurves = (): Accessor<(id: string) => Curve | undefined> =>
  useCytoscapeState("position pan zoom resize style add remove", (cy) => {
    const known = new Map<string, Curve | undefined>();
    return (id) => {
      if (!known.has(id)) {
        const edge = cy.$id(id) as cytoscape.EdgeSingular;
        known.set(id, edge.nonempty() ? curveOf(edge) : undefined);
      }
      return known.get(id);
    };
  });
