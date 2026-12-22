import { createEffect } from "solid-js";

import { useCytoscape } from "../../src";
import { startCanvas, STILL } from "../shared/startCanvas";
import { useCurves } from "../shared/useCurves";
import { FAILURE, TRAFFIC } from "./theme";
import { INCOMING, type Link, OUTGOING, SERVICES } from "./topology";

/** A request on its way through the system. A failed one goes back the way it came. */
type Request = { readonly way: Link[]; at: number; failed: boolean };

export type Report = {
  /** Calls each service got since the last report. */
  readonly calls: ReadonlyMap<string, number>;
  readonly served: number;
  readonly failed: number;
};

const SPEED = 230; // pixels a second
const REQUESTS_PER_SECOND = 26;
const REPORT_MS = 400;
const TRAIL = 7;

const CLIENT_LINKS = SERVICES.filter((s) => INCOMING.get(s.id)!.length === 0).flatMap((s) =>
  OUTGOING.get(s.id)!,
);

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

/**
 * The requests, drawn on a canvas of their own above the graph. Where the edges are comes from the
 * graph as an accessor, so the traffic follows a dragged node or a running layout by itself.
 */
export const Traffic = (props: {
  down: ReadonlySet<string>;
  /** The links to show. All of them when there is no set. */
  traced: ReadonlySet<string> | undefined;
  onReport: (report: Report) => void;
}) => {
  let canvas!: HTMLCanvasElement;
  const cy = useCytoscape();

  const curves = useCurves();

  // A canvas and its clock are outside Solid: this starts them, and stops them with the page.
  createEffect(cy, (cy) => {
    const requests: Request[] = [];
    const shocks = new Map<string, number>();
    let calls = new Map<string, number>();
    let served = 0;
    let failed = 0;
    let due = 0;
    let reported = performance.now();

    const arrive = (request: Request): boolean => {
      if (request.failed) {
        request.way.pop();
        if (request.way.length === 0) failed++;
        request.at = 1;
        return request.way.length > 0;
      }
      const { target } = request.way.at(-1)!;
      calls.set(target, (calls.get(target) ?? 0) + 1);
      if (props.down.has(target)) {
        request.failed = true;
        return true;
      }
      const next = OUTGOING.get(target)!;
      if (next.length === 0) {
        served++;
        return false;
      }
      request.way.push(pick(next));
      request.at = 0;
      return true;
    };

    const move = (seconds: number) => {
      due += seconds * REQUESTS_PER_SECOND;
      for (; due >= 1; due--) {
        const link = pick(CLIENT_LINKS);
        calls.set(link.source, (calls.get(link.source) ?? 0) + 1);
        if (props.down.has(link.source)) failed++;
        else requests.push({ way: [link], at: 0, failed: false });
      }
      for (let i = requests.length - 1; i >= 0; i--) {
        const request = requests[i]!;
        const { length } = curves()(request.way.at(-1)!.id)!;
        const step = (seconds * SPEED) / Math.max(length, 60);
        request.at += request.failed ? -step * 1.5 : step;
        const there = request.failed ? request.at <= 0 : request.at >= 1;
        if (there && !arrive(request)) requests.splice(i, 1);
      }
    };

    const draw = (context: CanvasRenderingContext2D, now: number) => {
      context.globalCompositeOperation = "lighter";

      for (const request of requests) {
        const { id } = request.way.at(-1)!;
        const curve = curves()(id)!;
        const color = request.failed ? FAILURE : TRAFFIC;
        const faint = props.traced && !props.traced.has(id) ? 0.1 : 1;
        const gap = 5 / Math.max(curve.length, 60);
        for (let i = 0; i < TRAIL; i++) {
          const t = request.at + (request.failed ? 1 : -1) * i * gap;
          if (t < 0 || t > 1) break;
          const { x, y } = curve.at(t);
          const strength = (1 - i / TRAIL) ** 1.6;
          context.fillStyle = `rgba(${color}, ${strength * 0.85 * faint})`;
          context.beginPath();
          context.arc(x, y, 0.8 + 1.5 * strength, 0, Math.PI * 2);
          context.fill();
          if (i === 0) {
            context.fillStyle = `rgba(${color}, ${0.16 * faint})`;
            context.beginPath();
            context.arc(x, y, 7, 0, Math.PI * 2);
            context.fill();
          }
        }
      }

      // A ring that leaves a service as it breaks, and goes on more quietly while it is down.
      for (const id of shocks.keys()) if (!props.down.has(id)) shocks.delete(id);
      for (const id of props.down) {
        if (!shocks.has(id)) shocks.set(id, now);
        const age = now - shocks.get(id)!;
        const first = age < 1400;
        const phase = (age % 1400) / 1400;
        const { x, y } = cy.$id(id).renderedPosition();
        context.strokeStyle = `rgba(${FAILURE}, ${(1 - phase) ** 2 * (first ? 0.95 : 0.4)})`;
        context.lineWidth = first ? 3 : 1.5;
        context.beginPath();
        context.arc(x, y, 22 * cy.zoom() + (1 - (1 - phase) ** 3) * (first ? 150 : 34), 0, 7);
        context.stroke();
      }
    };

    return startCanvas(canvas, (context, seconds, now) => {
      move(seconds);
      if (!STILL) draw(context, now);
      if (now - reported < REPORT_MS) return;
      reported = now;
      props.onReport({ calls, served, failed });
      calls = new Map();
      served = failed = 0;
    });
  });

  return <canvas ref={(el) => (canvas = el)} class="overlay-canvas" aria-hidden="true" />;
};
