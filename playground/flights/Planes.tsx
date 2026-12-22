import { createEffect } from "solid-js";

import { useCytoscape, useCytoscapeState } from "../../src";
import { startCanvas, STILL } from "../shared/startCanvas";
import { useCurves } from "../shared/useCurves";
import { type Journey, LAND, ROUTES } from "./atlas";
import { GOLD } from "./theme";

type Plane = { readonly route: (typeof ROUTES)[number]; readonly back: boolean; at: number };

/** Kilometres a second: a flight from London to New York takes about six. */
const SPEED = 900;
const TRAIL = 9;

/** Routes that many airlines fly get more planes. */
const DEPARTURES = ROUTES.flatMap((route) =>
  Array.from({ length: Math.min(route.airlines, 6) }, () => route),
);
const take = (at: number): Plane => ({
  route: DEPARTURES[Math.floor(Math.random() * DEPARTURES.length)]!,
  back: Math.random() < 0.5,
  at,
});

/**
 * The planes, and under them the land, on a canvas above the graph. The graph itself is not drawn
 * again for them: they only ask it where its edges are.
 */
export const Planes = (props: {
  count: number;
  /** The world is there only when the graph is laid out as a map. */
  land: boolean;
  closed: ReadonlySet<string>;
  /** The airport whose routes stand out, if any. */
  focus: string | undefined;
  journey: Journey | undefined;
}) => {
  let canvas!: HTMLCanvasElement;
  const cy = useCytoscape();
  const curves = useCurves();
  const viewport = useCytoscapeState("pan zoom resize", (cy) => ({ zoom: cy.zoom(), ...cy.pan() }));

  // A canvas and its clock are outside Solid: this starts them, and stops them with the page.
  createEffect(cy, () => {
    const planes = Array.from({ length: props.count }, () => take(Math.random()));
    let land = 0;
    let courier = 0;

    return startCanvas(canvas, (context, seconds) => {
      // The land fades in once the airports are nearly there, and out as they leave.
      land += ((props.land ? 1 : 0) - land) * Math.min(seconds * (props.land ? 1.6 : 9), 1);
      if (land > 0.01) {
        const { zoom, x, y } = viewport();
        const size = Math.max(1.6 * zoom, 0.8);
        context.fillStyle = `rgba(122, 148, 214, ${0.3 * land})`;
        for (const dot of LAND) {
          context.fillRect(dot.x * zoom + x - size / 2, dot.y * zoom + y - size / 2, size, size);
        }
      }
      if (STILL) return;

      const curveOf = curves();
      context.globalCompositeOperation = "lighter";
      for (let i = 0; i < planes.length; i++) {
        const plane = planes[i]!;
        const { route } = plane;
        plane.at += (seconds * SPEED) / Math.max(route.km, 700);
        if (plane.at > 1 || props.closed.has(route.source) || props.closed.has(route.target)) {
          planes[i] = take(0);
          continue;
        }
        if (props.land && route.wraps) continue;
        const curve = curveOf(route.id);
        if (!curve) continue;
        const { focus } = props;
        const away = focus !== undefined && route.source !== focus && route.target !== focus;
        const gap = 3.2 / Math.max(curve.length, 20);
        context.fillStyle = route.color;
        for (let j = 0; j < TRAIL; j++) {
          const t = plane.at - j * gap;
          if (t < 0) break;
          const { x, y } = curve.at(plane.back ? 1 - t : t);
          const strength = 1 - j / TRAIL;
          context.globalAlpha = strength ** 1.5 * (away ? 0.12 : 0.95);
          const size = 0.8 + 1.5 * strength;
          context.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }

      // One more, on the way the visitor asked for.
      const { journey } = props;
      if (!journey) return;
      const legs = journey.stops.slice(1).map((to, i) => {
        const from = journey.stops[i]!;
        const forward = journey.routes.has(`${from}-${to}`);
        return { forward, curve: curveOf(forward ? `${from}-${to}` : `${to}-${from}`) };
      });
      courier = (courier + seconds * 0.55) % legs.length;
      const leg = legs[Math.floor(courier)];
      if (!leg?.curve) return;
      const along = (t: number) => leg.curve!.at(leg.forward ? t : 1 - t);
      const t = courier % 1;
      const here = along(t);
      const next = along(Math.min(t + 0.02, 1));
      const last = along(Math.max(t - 0.02, 0));
      context.globalAlpha = 0.25;
      context.fillStyle = GOLD;
      context.beginPath();
      context.arc(here.x, here.y, 17, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
      context.fillStyle = "#ffffff";
      context.translate(here.x, here.y);
      context.rotate(Math.atan2(next.y - last.y, next.x - last.x));
      context.fill(PLANE);
    });
  });

  return <canvas ref={(el) => (canvas = el)} class="overlay-canvas" aria-hidden="true" />;
};

/** A plane that flies to the right, from above. */
const PLANE = new Path2D(
  "M11 0C11-1 9-1.6 7-1.6L3-1.6-1-9-3-9-1-1.6-6-1.6-8-4.4-9.4-4.4-8.4 0-9.4 4.4-8 4.4-6 1.6-1 1.6-3 9-1 9 3 1.6 7 1.6C9 1.6 11 1 11 0Z",
);
