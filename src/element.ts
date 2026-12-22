import type cytoscape from "cytoscape";
import { deep } from "solid-js";

import type { ElementEvents } from "./types";

/** One declared element, as plain values: nothing in it is a store or shared with the caller. */
export type ElementSpec = {
  readonly group: cytoscape.ElementGroup;
  readonly id: string;
  /** The compound node a node is in. */
  readonly parent?: string;
  /** The nodes an edge connects. */
  readonly source?: string;
  readonly target?: string;
  /** The element's data without the fields above that its group has. */
  readonly data: Fields;
  readonly position?: cytoscape.Position;
  readonly renderedPosition?: cytoscape.Position;
  readonly flags: ElementFlags;
  readonly classes: readonly string[];
  readonly style: Fields;
  readonly scratch: Fields;
  readonly events: ElementEvents;
};

export type Fields = Readonly<Record<string, unknown>>;

export const FLAGS = ["selected", "selectable", "locked", "grabbable", "pannable"] as const;
export type ElementFlags = { readonly [K in (typeof FLAGS)[number]]?: boolean };

/** An element as `elements` takes it, or as the props of a component describe it. */
export type ElementSource = Partial<Omit<cytoscape.ElementDefinition, "data" | "removed">> & {
  readonly data?: object;
  readonly events?: ElementEvents;
};

/** What each group keeps in its data to say where it is in the graph. The rest is the caller's. */
const STRUCTURE: Readonly<Record<cytoscape.ElementGroup, readonly string[]>> = {
  nodes: ["id", "parent"],
  edges: ["id", "source", "target"],
};

const toId = (value: unknown): string | undefined =>
  value === undefined || value === null || value === "" ? undefined : String(value);

/** A tracked, plain copy. Cytoscape writes into the objects it is given, so it never gets yours. */
export const copyFields = (value: object | undefined): Fields => {
  const fields: Record<string, unknown> = {};
  if (value) for (const [key, field] of Object.entries(deep(value))) fields[key] = field;
  return fields;
};

const copyPosition = (value: cytoscape.Position | undefined): cytoscape.Position | undefined =>
  value && { x: value.x, y: value.y };

const toClasses = (value: string | readonly string[] | undefined): readonly string[] => [
  ...new Set((typeof value === "string" ? value.split(/\s+/) : [...(value ?? [])]).filter(Boolean)),
];

/** What identifies an element of a list from one version of the list to the next. */
export const keyOf = (source: ElementSource): string => {
  const { id, source: from, target: to } = (source.data ?? {}) as Fields;
  return toId(id) ?? `${String(from)}\u0000${String(to)}`;
};

/**
 * Reads an element into a spec. Every field is read here, so whatever computation calls this
 * tracks exactly this element: with a store, one written field re-runs one element.
 *
 * @param fallbackId - The id of an edge that has none of its own
 * @param listGroup - The group of the list the element is in, for one that does not say
 */
export const readElement = (
  source: ElementSource,
  fallbackId: string,
  listGroup?: cytoscape.ElementGroup,
): ElementSpec => {
  const data = copyFields(source.data);
  const from = toId(data["source"]);
  const to = toId(data["target"]);
  const group =
    source.group ?? listGroup ?? (from !== undefined && to !== undefined ? "edges" : "nodes");
  const id = toId(data["id"]) ?? (group === "edges" ? fallbackId : undefined);
  if (id === undefined) {
    throw new Error("[solid-cytoscape] A node needs an id (`data.id`): updates are matched by it.");
  }

  const flags: { -readonly [K in keyof ElementFlags]: ElementFlags[K] } = {};
  for (const flag of FLAGS) if (source[flag] !== undefined) flags[flag] = source[flag];

  return {
    group,
    id,
    ...(group === "nodes" ? { parent: toId(data["parent"]) } : { source: from, target: to }),
    data: Object.fromEntries(
      Object.entries(data).filter(([key]) => !STRUCTURE[group].includes(key)),
    ),
    position: copyPosition(source.position),
    renderedPosition: copyPosition(source.renderedPosition),
    flags,
    classes: toClasses(source.classes),
    style: copyFields((source.style ?? source.css) as object | undefined),
    scratch: copyFields(source.scratch as object | undefined),
    events: { ...source.events },
  };
};

const sameFields = (a: object, b: object): boolean => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is((a as Fields)[key], (b as Fields)[key]))
  );
};

export const samePosition = (
  a: cytoscape.Position | undefined,
  b: cytoscape.Position | undefined,
): boolean => a === b || (!!a && !!b && a.x === b.x && a.y === b.y);

/** Whether two specs say the same, so that a list of new but equal objects changes nothing. */
export const sameElement = (a: ElementSpec, b: ElementSpec): boolean =>
  a.group === b.group &&
  a.id === b.id &&
  a.parent === b.parent &&
  a.source === b.source &&
  a.target === b.target &&
  samePosition(a.position, b.position) &&
  samePosition(a.renderedPosition, b.renderedPosition) &&
  sameFields(a.data, b.data) &&
  sameFields(a.flags, b.flags) &&
  sameFields(a.classes, b.classes) &&
  sameFields(a.style, b.style) &&
  sameFields(a.scratch, b.scratch) &&
  sameFields(a.events, b.events);
