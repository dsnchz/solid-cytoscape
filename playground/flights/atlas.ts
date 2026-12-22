import cytoscape from "cytoscape";

import data from "./data.json";

export type RegionId = "eu" | "na" | "sa" | "af" | "as" | "oc";

export const REGIONS: readonly {
  readonly id: RegionId;
  readonly label: string;
  readonly color: string;
}[] = [
  { id: "na", label: "North America", color: "#ff9a5a" },
  { id: "sa", label: "South America", color: "#5fdc9a" },
  { id: "eu", label: "Europe", color: "#7da4ff" },
  { id: "af", label: "Africa", color: "#ffd35c" },
  { id: "as", label: "Asia", color: "#ff6f9f" },
  { id: "oc", label: "Oceania", color: "#5fdff2" },
];
const COLOR = new Map(REGIONS.map((r) => [r.id, r.color]));

type Position = { readonly x: number; readonly y: number };

export type Airport = {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly country: string;
  readonly region: RegionId;
  readonly color: string;
  readonly routes: number;
  /** On the map. */
  readonly place: Position;
};

export type Route = {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly color: string;
  readonly km: number;
  readonly airlines: number;
  /** Crosses the edge of the map, where a line would go the wrong way round the world. */
  readonly wraps: boolean;
  /** How far the arc on the map bends towards the pole. */
  readonly bend: number;
};

export const MAP_WIDTH = 1400;
const RADIANS = Math.PI / 180;

/** Miller's projection: a familiar world, without Mercator's huge north. */
export const project = (lon: number, lat: number): Position => ({
  x: (lon / 360) * MAP_WIDTH,
  y: (-1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RADIANS)) * MAP_WIDTH) / (2 * Math.PI),
});

const counts = new Map<string, number>();
for (const [a, b] of data.routes as [string, string, number][]) {
  for (const id of [a, b]) counts.set(id, (counts.get(id) ?? 0) + 1);
}

type Row = [string, string, string, string, RegionId, number, number];
const rows = new Map((data.airports as Row[]).map((row) => [row[0], row]));

export const AIRPORTS: readonly Airport[] = [...rows.values()].map(
  ([id, name, city, country, region, lat, lon]) => ({
    id,
    name,
    city,
    country,
    region,
    color: COLOR.get(region)!,
    routes: counts.get(id)!,
    place: project(lon, lat),
  }),
);
export const AIRPORT: ReadonlyMap<string, Airport> = new Map(AIRPORTS.map((a) => [a.id, a]));

const distance = (from: Row, to: Row) => {
  const [lat1, lat2] = [from[5] * RADIANS, to[5] * RADIANS];
  const h =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(((to[6] - from[6]) * RADIANS) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
};

export const ROUTES: readonly Route[] = (data.routes as [string, string, number][]).map(
  ([a, b, airlines]) => {
    // From west to east, so that every arc bends the same way.
    const [source, target] = rows.get(a)![6] <= rows.get(b)![6] ? [a, b] : [b, a];
    const [from, to] = [AIRPORT.get(source)!, AIRPORT.get(target)!];
    const length = Math.hypot(to.place.x - from.place.x, to.place.y - from.place.y);
    return {
      id: `${source}-${target}`,
      source,
      target,
      airlines,
      color: from.routes >= to.routes ? from.color : to.color,
      km: distance(rows.get(a)!, rows.get(b)!),
      wraps: to.place.x - from.place.x > MAP_WIDTH / 2,
      bend: -length * 0.17,
    };
  },
);

/** The land, as dots: x and y in turn. */
export const LAND: readonly Position[] = Array.from({ length: data.land.length / 2 }, (_, i) =>
  project(data.land[2 * i]!, data.land[2 * i + 1]!),
);

/** The same network for Cytoscape's algorithms, apart from what is on the screen. */
const network = cytoscape({
  headless: true,
  elements: [
    ...AIRPORTS.map(({ id }) => ({ data: { id } })),
    ...ROUTES.map(({ id, source, target, km }) => ({ data: { id, source, target, km } })),
  ],
});
const open = (closed: ReadonlySet<string>) =>
  network
    .elements()
    .filter((e) =>
      e.isNode()
        ? !closed.has(e.id())
        : ![e.source().id(), e.target().id()].some((id) => closed.has(id)),
    );

export type Journey = {
  readonly stops: readonly string[];
  readonly routes: ReadonlySet<string>;
  readonly km: number;
};

/** What a stop is worth avoiding, in km. */
const STOPOVER = 600;

/** The shortest way between two airports that are open. */
export const journey = (
  from: string,
  to: string,
  closed: ReadonlySet<string>,
): Journey | undefined => {
  if (closed.has(from) || closed.has(to)) return undefined;
  const { found, path } = open(closed).aStar({
    root: network.$id(from),
    goal: network.$id(to),
    weight: (edge) => (edge.data("km") as number) + STOPOVER,
  });
  if (!found) return undefined;
  return {
    stops: path.nodes().map((n) => n.id()),
    routes: new Set(path.edges().map((e) => e.id())),
    km: path.edges().reduce((sum, e) => sum + (e.data("km") as number), 0),
  };
};

/** How many flights away every airport is from one of them. */
export const flightsFrom = (id: string): ReadonlyMap<string, number> => {
  const flights = new Map<string, number>();
  network.elements().bfs({
    root: network.$id(id),
    visit: (node, _edge, _previous, _i, depth) => void flights.set(node.id(), depth),
  });
  return flights;
};

/** On how many of the shortest ways between any two others an airport is, from 0 to 1. */
export const crossroads = (): Record<string, number> => {
  const { betweennessNormalized } = network.elements().betweennessCentrality({});
  return Object.fromEntries(AIRPORTS.map(({ id }) => [id, betweennessNormalized(network.$id(id))]));
};
