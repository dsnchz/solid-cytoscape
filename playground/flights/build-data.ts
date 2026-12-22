/**
 * Makes `data.json`, the flight network of the first page:
 *
 *   bun playground/flights/build-data.ts
 *
 * Airports and routes are from OpenFlights (https://openflights.org/data, Open Database License),
 * whose routes are those of June 2014. The land is Natural Earth's (public domain), as packaged by
 * world-atlas. The result is a selection: the busiest airports, and of their routes the ones that
 * most airlines fly, with the long ones that hold the continents together.
 */
const OPENFLIGHTS = "https://raw.githubusercontent.com/jpatokal/openflights/master/data";
const LAND = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json";

const AIRPORTS = 620;
const NEAREST = 3; // routes kept for every airport
const LONG_HAUL = 5; // routes to other regions kept for every hub
const HUB = 70; // routes that make an airport a hub

const SOUTH_AMERICA = new Set(
  "Argentina,Bolivia,Brazil,Chile,Colombia,Ecuador,French Guiana,Guyana,Paraguay,Peru,Suriname,Uruguay,Venezuela".split(
    ",",
  ),
);
const OCEANIA = /^(Australia|Pacific|Antarctica)\//;

const text = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
};

const cells = (line: string): string[] =>
  [...line.matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map((m) => m[1] ?? m[2] ?? "");

const regionOf = (zone: string, country: string): string | undefined => {
  if (SOUTH_AMERICA.has(country)) return "sa";
  if (OCEANIA.test(zone) && country !== "United States") return "oc";
  if (zone.startsWith("America/") || country === "United States") return "na";
  if (zone.startsWith("Europe/") || /^Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe)/.test(zone))
    return "eu";
  if (zone.startsWith("Asia/") || /^Indian\/(Maldives|Christmas|Cocos)/.test(zone)) return "as";
  if (zone.startsWith("Africa/") || /^(Indian|Atlantic)\//.test(zone)) return "af";
  return undefined;
};

type Airport = {
  code: string;
  name: string;
  city: string;
  country: string;
  region: string;
  lat: number;
  lon: number;
};

const airports = new Map<string, Airport>();
for (const line of (await text(`${OPENFLIGHTS}/airports.dat`)).split("\n")) {
  const [, name, city, country, code, , lat, lon, , , , zone] = cells(line);
  if (!code || code.length !== 3 || !name || !city || !country || !zone) continue;
  const region = regionOf(zone, country);
  if (!region) continue;
  airports.set(code, { code, name, city, country, region, lat: Number(lat), lon: Number(lon) });
}

/** Airlines on each route, whichever way they fly. */
const airlines = new Map<string, Set<string>>();
for (const line of (await text(`${OPENFLIGHTS}/routes.dat`)).split("\n")) {
  const [airline, , from, , to, , codeshare] = line.split(",");
  if (!airline || !from || !to || from === to || codeshare === "Y") continue;
  if (!airports.has(from) || !airports.has(to)) continue;
  const key = [from, to].sort().join("-");
  airlines.set(key, (airlines.get(key) ?? new Set()).add(airline));
}

const partners = new Map<string, Map<string, number>>();
const connect = (a: string, b: string, weight: number) =>
  partners.set(a, (partners.get(a) ?? new Map<string, number>()).set(b, weight));
for (const [key, { size }] of airlines) {
  const [a, b] = key.split("-") as [string, string];
  connect(a, b, size);
  connect(b, a, size);
}
const degree = (code: string) => partners.get(code)?.size ?? 0;

const chosen = new Set(
  [...partners.keys()]
    .sort((a, b) => degree(b) - degree(a) || a.localeCompare(b))
    .slice(0, AIRPORTS),
);
const routes = new Set<string>();
for (const code of chosen) {
  const known = [...partners.get(code)!].filter(([other]) => chosen.has(other));
  const value = ([other, weight]: [string, number]) => weight * Math.sqrt(degree(other));
  const best = known.sort((a, b) => value(b) - value(a) || a[0].localeCompare(b[0]));
  const far = best.filter(([other]) => airports.get(other)!.region !== airports.get(code)!.region);
  for (const [other] of [
    ...best.slice(0, NEAREST),
    ...(degree(code) >= HUB ? far.slice(0, LONG_HAUL) : []),
  ]) {
    routes.add([code, other].sort().join("-"));
  }
}

// What the selection cut off from the rest is no use for finding a way.
const reached = new Set(["LHR"]);
for (const code of reached) {
  for (const route of routes) {
    const [a, b] = route.split("-") as [string, string];
    if (a === code) reached.add(b);
    else if (b === code) reached.add(a);
  }
}

// The land, as dots on a grid.
const land = JSON.parse(await text(LAND)) as {
  arcs: [number, number][][];
  transform: { scale: [number, number]; translate: [number, number] };
  objects: { land: { geometries: { type: string; arcs: number[][] | number[][][] }[] } };
};
const { scale, translate } = land.transform;
const arcs = land.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]] as const;
  });
});
const rings = land.objects.land.geometries
  .flatMap((g) => (g.type === "Polygon" ? [g.arcs as number[][]] : (g.arcs as number[][][])))
  .flat()
  .map((ring) => ring.flatMap((i) => (i >= 0 ? arcs[i]! : [...arcs[~i]!].reverse())));
const isLand = (lon: number, lat: number) => {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
        inside = !inside;
    }
  }
  return inside;
};
const STEP = 2;
const dots: number[] = [];
for (let lat = -55; lat <= 76; lat += STEP) {
  // Every other row is shifted by half a step, which reads as an even texture.
  for (let lon = -180 + ((((lat + 55) / STEP) % 2) * STEP) / 2; lon < 180; lon += STEP) {
    if (isLand(lon, lat)) dots.push(lon, lat);
  }
}

const round = (value: number) => Math.round(value * 100) / 100;
const data = {
  source: "OpenFlights.org, Open Database License (ODbL) 1.0. Routes as of June 2014, a selection.",
  airports: [...reached]
    .map((code) => airports.get(code)!)
    .sort((a, b) => degree(b.code) - degree(a.code) || a.code.localeCompare(b.code))
    .map((a) => [a.code, a.name, a.city, a.country, a.region, round(a.lat), round(a.lon)]),
  routes: [...routes]
    .filter((route) => reached.has(route.slice(0, 3)))
    .sort()
    .map((route) => [route.slice(0, 3), route.slice(4), airlines.get(route)!.size]),
  land: dots,
};
await Bun.write(
  `${import.meta.dir}/data.json`,
  `{\n${Object.entries(data)
    .map(([key, value]) => `"${key}": ${JSON.stringify(value)}`)
    .join(",\n")}\n}\n`,
);
console.log(
  `${data.airports.length} airports, ${data.routes.length} routes, ${dots.length / 2} dots`,
);
