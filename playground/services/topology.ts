import type { IconName } from "./icons";

/** The system on the first page: an online shop, from its customers to its databases. */
export const TEAMS = [
  { id: "clients", label: "Customers" },
  { id: "edge", label: "Edge" },
  { id: "storefront", label: "Storefront" },
  { id: "core", label: "Core" },
  { id: "data", label: "Data" },
] as const;

type Team = (typeof TEAMS)[number]["id"];

export type Service = {
  readonly id: string;
  readonly label: string;
  readonly team: Team;
  readonly icon: IconName;
};

const service = (id: string, label: string, team: Team, icon: IconName): Service => ({
  id,
  label,
  team,
  icon,
});

export const SERVICES: readonly Service[] = [
  service("web", "Web", "clients", "screen"),
  service("mobile", "Mobile", "clients", "phone"),
  service("partners", "Partners", "clients", "link"),
  service("cdn", "CDN", "edge", "globe"),
  service("gateway", "Gateway", "edge", "split"),
  service("search", "Search", "storefront", "search"),
  service("catalog", "Catalog", "storefront", "tag"),
  service("cart", "Cart", "storefront", "cart"),
  service("checkout", "Checkout", "storefront", "check"),
  service("profile", "Profile", "storefront", "user"),
  service("auth", "Auth", "storefront", "lock"),
  service("recommend", "For you", "core", "star"),
  service("pricing", "Pricing", "core", "percent"),
  service("inventory", "Inventory", "core", "box"),
  service("payments", "Payments", "core", "card"),
  service("orders", "Orders", "core", "list"),
  service("index", "Index", "data", "disk"),
  service("cache", "Cache", "data", "bolt"),
  service("products", "Products", "data", "disk"),
  service("ledger", "Ledger", "data", "disk"),
  service("orders-db", "Order log", "data", "disk"),
  service("users", "Users", "data", "disk"),
];

export type Link = { readonly id: string; readonly source: string; readonly target: string };

/** Who calls whom. */
export const LINKS: readonly Link[] = Object.entries({
  web: ["cdn", "gateway"],
  mobile: ["gateway"],
  partners: ["gateway"],
  gateway: ["search", "catalog", "cart", "checkout", "profile", "auth"],
  search: ["recommend", "index"],
  catalog: ["recommend", "pricing", "products"],
  cart: ["pricing", "inventory"],
  checkout: ["inventory", "payments", "orders"],
  profile: ["orders", "users"],
  auth: ["users"],
  recommend: ["index", "cache"],
  pricing: ["cache"],
  inventory: ["products"],
  payments: ["ledger"],
  orders: ["orders-db"],
}).flatMap(([source, targets]) =>
  targets.map((target) => ({ id: `${source}-${target}`, source, target })),
);

const group = (key: "source" | "target") => {
  const links = new Map<string, Link[]>(SERVICES.map((s) => [s.id, []]));
  for (const link of LINKS) links.get(link[key])!.push(link);
  return links;
};
/** The links that leave a service, and those that arrive at it. */
export const OUTGOING = group("source");
export const INCOMING = group("target");

/**
 * The services that can be reached from `from`, each with how many calls away it is: up the calls
 * (who depends on these) or down (what these depend on).
 */
export const reach = (from: Iterable<string>, way: "up" | "down"): ReadonlyMap<string, number> => {
  const hops = new Map([...from].map((id) => [id, 0]));
  // A Map visits what is added while it is iterated, so this goes on until there is nothing new.
  for (const [id, distance] of hops) {
    const links = (way === "up" ? INCOMING : OUTGOING).get(id)!;
    for (const link of links) {
      const next = way === "up" ? link.source : link.target;
      if (!hops.has(next)) hops.set(next, distance + 1);
    }
  }
  return hops;
};

const ALONG = 210;
const ACROSS = 86;

/** One column for each team; on a tall screen, one row. */
export const placeByTeam = (portrait: boolean): Record<string, { x: number; y: number }> =>
  Object.fromEntries(
    TEAMS.flatMap((team, column) => {
      const members = SERVICES.filter((s) => s.team === team.id);
      return members.map((member, i) => {
        const along = column * (portrait ? 150 : ALONG);
        const across = (i - (members.length - 1) / 2) * ACROSS * (6 / Math.max(members.length, 4));
        return [member.id, portrait ? { x: across, y: along } : { x: along, y: across }];
      });
    }),
  );
