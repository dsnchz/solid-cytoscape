import type cytoscape from "cytoscape";

import { STILL } from "../shared/startCanvas";
import { AIRPORTS, flightsFrom, type RegionId, REGIONS } from "./atlas";
import type { Findings } from "./network.worker";

export type View = "map" | "network" | "rings" | "regions";
type Positions = Record<string, cytoscape.Position>;

const MOTION = {
  animate: !STILL,
  animationDuration: 1100,
  animationEasing: "ease-in-out-cubic",
  fit: true,
} as const;

const preset = (positions: Positions, padding = 26): cytoscape.PresetLayoutOptions => ({
  name: "preset",
  positions,
  ...MOTION,
  padding,
});

export const MAP = preset(Object.fromEntries(AIRPORTS.map((a) => [a.id, { ...a.place }])));

type Worked = {
  /** The layout of the network, by the forces between its airports. */
  readonly network: Promise<cytoscape.LayoutOptions>;
  readonly crossroads: Promise<Readonly<Record<string, number>>>;
};
let worked: Worked | undefined;
/** What takes too long for the page itself: a worker does it, once, when it is first asked for. */
export const inWorker = (): Worked => {
  if (worked) return worked;
  const network = Promise.withResolvers<cytoscape.LayoutOptions>();
  const crossroads = Promise.withResolvers<Readonly<Record<string, number>>>();
  const worker = new Worker(new URL("./network.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<Findings>) => {
    if ("positions" in data) return network.resolve(preset(data.positions));
    crossroads.resolve(data.crossroads);
    worker.terminate();
  };
  worker.onerror = (event) => {
    for (const { reject } of [network, crossroads]) reject(new Error(event.message));
  };
  return (worked = { network: network.promise, crossroads: crossroads.promise });
};

const ORDER = new Map(REGIONS.map((r, i) => [r.id, i]));

const ROW = 15;
/**
 * A ring for each flight it takes from one airport, as many rows deep as it needs, and sorted by
 * region.
 */
export const rings = (from: string): cytoscape.LayoutOptions => {
  const flights = flightsFrom(from);
  const ring = (id: string) => flights.get(id) ?? 0;
  const positions: Positions = {};
  let inner = 0;
  for (let n = 0; n <= Math.max(...flights.values()); n++) {
    const members = AIRPORTS.filter((a) => ring(a.id) === n).sort(
      (a, b) => ORDER.get(a.region)! - ORDER.get(b.region)!,
    );
    let rows = 1;
    // Every row is longer than the one inside it, so this takes a few tries.
    while (2 * Math.PI * (inner + (rows * ROW) / 2) * rows < members.length * ROW && n > 0) rows++;
    members.forEach((member, i) => {
      const angle = (i / members.length) * 2 * Math.PI - Math.PI / 2;
      const radius = inner + (i % rows) * ROW;
      positions[member.id] = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    });
    inner += (rows - 1) * ROW + 62;
  }
  return preset(positions);
};

const CENTERS: Record<RegionId, cytoscape.Position> = {
  na: { x: -430, y: -90 },
  sa: { x: -225, y: 165 },
  eu: { x: 0, y: -80 },
  af: { x: 95, y: 195 },
  as: { x: 420, y: -40 },
  oc: { x: 610, y: 175 },
};
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** The airports of a region as the seeds of a sunflower, the busiest in the middle. */
export const REGION_BUBBLES = preset(
  Object.fromEntries(
    REGIONS.flatMap(({ id }) =>
      AIRPORTS.filter((a) => a.region === id).map((a, i) => {
        const radius = 11.5 * Math.sqrt(i + 0.3);
        const { x, y } = CENTERS[id];
        return [
          a.id,
          { x: x + radius * Math.cos(i * GOLDEN), y: y + radius * Math.sin(i * GOLDEN) },
        ];
      }),
    ),
  ),
  // Room for the regions themselves, which close around them.
  54,
);
