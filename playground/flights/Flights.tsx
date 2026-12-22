import type cytoscape from "cytoscape";
import { createMemo, createProjection, createSignal, For, isPending, Show } from "solid-js";

import { Cytoscape, useCytoscape, useCytoscapeState } from "../../src";
import { leaveSwipes, TOUCH } from "../shared/startCanvas";
import { AIRPORT, AIRPORTS, journey, type RegionId, REGIONS, ROUTES } from "./atlas";
import { inWorker, MAP, REGION_BUBBLES, rings, type View } from "./layouts";
import { Planes } from "./Planes";
import { ELSEWHERE, ON_THE_MAP } from "./theme";

const VIEWS: readonly { readonly id: View; readonly label: string; readonly title: string }[] = [
  { id: "map", label: "World map", title: "Every airport where it is" },
  { id: "network", label: "Network", title: "Forces pull airports with many routes together" },
  { id: "rings", label: "Rings", title: "A ring for each flight away from the first airport" },
  { id: "regions", label: "Regions", title: "Airports inside a node for their region" },
];

const HUBS = new Set(AIRPORTS.slice(0, 34).map((a) => a.id));
const BY_CITY = [...AIRPORTS].sort((a, b) => a.city.localeCompare(b.city));
const PHONE = matchMedia("(max-width: 800px)").matches;
const PLANES = PHONE ? 150 : 420;

const number = (value: number) => value.toLocaleString("en-US");
const city = (id: string) => AIRPORT.get(id)!.city;

const toggled = <T,>(set: ReadonlySet<T>, item: T): ReadonlySet<T> => {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
};

/** HTML that stays with an airport, wherever it goes. */
const Card = (props: { id: string; closed: boolean }) => {
  const airport = () => AIRPORT.get(props.id)!;
  const at = useCytoscapeState("position pan zoom resize", (cy) => {
    const node = cy.$id(props.id);
    return node.nonempty()
      ? { ...node.renderedPosition(), below: node.renderedPosition().y < 130, width: cy.width() }
      : undefined;
  });
  return (
    <Show when={at()}>
      {(at) => (
        <div
          class={["card", at().below && "below"]}
          style={{
            left: `${Math.min(Math.max(at().x, 120), at().width - 120)}px`,
            top: `${at().y}px`,
          }}
        >
          <strong>{airport().city}</strong> <span>{airport().id}</span>
          <div>{airport().name}</div>
          <div>{props.closed ? "Closed" : `${airport().routes} routes, ${airport().country}`}</div>
        </div>
      )}
    </Show>
  );
};

const ZoomButtons = () => {
  const cy = useCytoscape();
  const zoom = (by: number) => {
    const level = cy().zoom() * by;
    const center = { x: cy().width() / 2, y: cy().height() / 2 };
    cy().animate({ zoom: { level, renderedPosition: center } }, { duration: 200 });
  };
  return (
    <div class="zoom">
      <button type="button" aria-label="Zoom in" onClick={() => zoom(1.5)}>
        +
      </button>
      <button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
        −
      </button>
      <button
        type="button"
        onClick={() => cy().animate({ fit: { eles: cy().elements(), padding: 26 } })}
      >
        Fit
      </button>
    </div>
  );
};

export const Flights = () => {
  const [view, setView] = createSignal<View>(PHONE ? "rings" : "map");
  const [from, setFrom] = createSignal("TOS");
  const [to, setTo] = createSignal<string | undefined>("AKL");
  const [closed, setClosed] = createSignal<ReadonlySet<string>>(new Set());
  const [hidden, setHidden] = createSignal<ReadonlySet<RegionId>>(new Set());
  const [hovered, setHovered] = createSignal<string>();
  const [byCrossroads, setByCrossroads] = createSignal(false);
  /** Whether the airports have arrived at their regions, which then close around them. */
  const [settled, setSettled] = createSignal(false);
  const grouped = () => view() === "regions" && settled();
  const [engaged, setEngaged] = createSignal(false);
  const [created, setCreated] = createSignal(0);

  const isShown = (id: string) => !hidden().has(AIRPORT.get(id)!.region);
  const airports = createMemo(() => AIRPORTS.filter((a) => isShown(a.id)));
  const routes = createMemo(() => ROUTES.filter((r) => isShown(r.source) && isShown(r.target)));

  // An airport that is not shown cannot be flown over either.
  const unavailable = createMemo(
    () => new Set([...closed(), ...AIRPORTS.filter((a) => !isShown(a.id)).map((a) => a.id)]),
  );
  const way = createMemo(() => {
    const goal = to();
    return goal === undefined ? undefined : journey(from(), goal, unavailable());
  });
  /**
   * The classes of the airports and routes that stand out, or step back. A projection, so that a
   * change reaches the elements whose classes differ, and not all 2,700.
   */
  const marks = createProjection<Record<string, string>>(() => {
    const [shut, trip, focus] = [closed(), way(), hovered()];
    const stops = new Set(trip?.stops ?? [from()]);
    const partners = new Set(focus === undefined ? [] : [focus]);
    const next: Record<string, string> = {};
    for (const { id, source, target } of ROUTES) {
      const lit = source === focus || target === focus;
      if (lit) partners.add(source).add(target);
      next[id] = [
        shut.has(source) || shut.has(target) ? "closed" : "",
        focus === undefined ? "" : lit ? "lit" : "dim",
        trip?.routes.has(id) ? "way" : "",
      ].join(" ");
    }
    for (const { id } of AIRPORTS) {
      next[id] = [
        shut.has(id) ? "closed" : stops.has(id) ? "way" : "",
        focus === undefined ? "" : id === focus ? "lit" : partners.has(id) ? "" : "dim",
      ].join(" ");
    }
    return next;
  }, {});

  // The network's layout is a promise: until it is there, the view before stays as it is.
  const layout = createMemo((): cytoscape.LayoutOptions | Promise<cytoscape.LayoutOptions> => {
    switch (view()) {
      case "map":
        return MAP;
      case "network":
        return inWorker().network;
      case "rings":
        return rings(from());
      case "regions":
        return REGION_BUBBLES;
    }
  });

  const crossroads = createMemo(() => (byCrossroads() ? inWorker().crossroads : undefined));
  const sizeOf = (id: string, routes: number) =>
    crossroads() ? 3 + 62 * Math.sqrt(crossroads()![id]!) : 3 + 1.9 * Math.sqrt(routes);

  /** A first tap says where from, a second one where to. */
  const tap = (id: string) => {
    if (closed().has(id)) return setClosed((all) => toggled(all, id));
    if (to() !== undefined || id === from()) {
      setFrom(id);
      setTo(undefined);
    } else setTo(id);
  };
  const surprise = () => {
    const open = airports().filter((a) => !closed().has(a.id));
    const any = () => open[Math.floor(Math.random() * open.length)]!.id;
    const start = any();
    setFrom(start);
    // The farthest of a few, for a way worth looking at.
    const candidates = Array.from({ length: 12 }, any).map((id) =>
      journey(start, id, unavailable()),
    );
    setTo(candidates.sort((a, b) => (b?.km ?? 0) - (a?.km ?? 0))[0]?.stops.at(-1));
  };

  // #region graph
  const Graph = () => (
    <Cytoscape
      class="stage-graph"
      role="group"
      aria-label={`${airports().length} airports and ${routes().length} routes between them`}
      stylesheet={view() === "map" ? ON_THE_MAP : ELSEWHERE}
      layout={layout()}
      relayout={!grouped()}
      minZoom={0.15}
      maxZoom={6}
      userZoomingEnabled={engaged()}
      userPanningEnabled={engaged()}
      boxSelectionEnabled={false}
      autoungrabify={TOUCH}
      events={{
        "tap node": (event) => tap(event.target.id()),
        "mouseover node": (event) => setHovered(event.target.id()),
        "mouseout node": () => setHovered(undefined),
        "grab node": () => setHovered(undefined),
        layoutstop: (event) =>
          setSettled(
            (event.layout.options as cytoscape.PresetLayoutOptions).positions ===
              REGION_BUBBLES.positions,
          ),
      }}
      onCreate={() => setCreated((n) => n + 1)}
    >
      {/* The regions close around their airports once these are there. */}
      <Show when={grouped()}>
        <For each={REGIONS.filter((r) => !hidden().has(r.id))}>
          {(region) => <Cytoscape.Node id={region.id} data={region} classes="region" />}
        </For>
      </Show>

      <For each={airports()}>
        {(airport) => (
          <Cytoscape.Node
            id={airport.id}
            parent={grouped() ? airport.region : undefined}
            data={{
              color: airport.color,
              city: airport.city,
              label: HUBS.has(airport.id) ? airport.id : "",
              size: sizeOf(airport.id, airport.routes),
            }}
            classes={marks[airport.id]}
          />
        )}
      </For>

      <For each={routes()}>
        {(route) => (
          <Cytoscape.Edge
            id={route.id}
            source={route.source}
            target={route.target}
            data={{ color: route.color, bend: route.bend }}
            classes={[route.wraps ? "wraps" : "", ...(marks[route.id] ?? "").split(" ")]}
          />
        )}
      </For>

      {/* From here on it is HTML, in a layer above the graph. */}
      <Planes
        count={PLANES}
        land={view() === "map"}
        closed={unavailable()}
        focus={hovered()}
        journey={way()}
      />
      <Show when={hovered()} keyed>
        {(id) => <Card id={id} closed={closed().has(id)} />}
      </Show>
      <ZoomButtons />
    </Cytoscape>
  );
  // #endregion graph

  return (
    <section class="stage" aria-label="The world's flight network">
      <div class="toolbar">
        <div class="segments" role="group" aria-label="Layout">
          <For each={VIEWS}>
            {(option) => (
              <button
                type="button"
                title={option.title}
                aria-pressed={view() === option.id ? "true" : "false"}
                onClick={() => setView(option.id)}
              >
                {option.label}
              </button>
            )}
          </For>
        </div>
        <div class="segments" role="group" aria-label="Size of the airports">
          <button
            type="button"
            title="The more routes, the bigger"
            aria-pressed={!byCrossroads() ? "true" : "false"}
            onClick={() => setByCrossroads(false)}
          >
            By routes
          </button>
          <button
            type="button"
            title="The more shortest ways lead over an airport, the bigger (betweenness centrality)"
            aria-pressed={byCrossroads() ? "true" : "false"}
            onClick={() => setByCrossroads(true)}
          >
            By stopovers
          </button>
        </div>
        <span class="busy" aria-live="polite">
          {isPending(layout) || isPending(crossroads) ? "A worker is on it…" : ""}
        </span>
        <dl class="stats">
          <div>
            <dt>airports</dt>
            <dd>{number(airports().length)}</dd>
          </div>
          <div>
            <dt>routes</dt>
            <dd>{number(routes().length)}</dd>
          </div>
          <div>
            <dt>planes</dt>
            <dd>{number(PLANES)}</dd>
          </div>
          <div title="How often the graph was created again since you came. Every change here is applied to the one that is there.">
            <dt>graph rebuilds</dt>
            <dd class="good">{Math.max(created() - 1, 0)}</dd>
          </div>
        </dl>
      </div>

      <div
        class="stage-frame"
        ref={leaveSwipes}
        onPointerDown={(event) => event.pointerType === "mouse" && setEngaged(true)}
        onPointerLeave={() => {
          setEngaged(false);
          // Cytoscape does not say so when the pointer leaves the graph from a node.
          setHovered(undefined);
        }}
      >
        <div class="finder" onPointerEnter={() => setHovered(undefined)}>
          <div class="finder-ends">
            <label>
              From
              <select value={from()} onChange={(event) => setFrom(event.currentTarget.value)}>
                <For each={BY_CITY}>
                  {(a) => <option value={a.id}>{`${a.city} (${a.id})`}</option>}
                </For>
              </select>
            </label>
            <label>
              To
              <select
                value={to() ?? ""}
                onChange={(event) => setTo(event.currentTarget.value || undefined)}
              >
                <option value="">Click an airport…</option>
                <For each={BY_CITY}>
                  {(a) => <option value={a.id}>{`${a.city} (${a.id})`}</option>}
                </For>
              </select>
            </label>
          </div>
          <Show when={to()}>
            <Show when={way()} fallback={<p class="no-way">No way through. Reopen an airport.</p>}>
              {(way) => (
                <>
                  <p class="way-length">
                    <strong>{number(way().km)} km</strong>, {way().stops.length - 1}{" "}
                    {way().stops.length === 2 ? "flight" : "flights"}
                  </p>
                  <ol class="way">
                    <For each={way().stops}>
                      {(id, i) => (
                        <li>
                          {city(id)}
                          <Show when={i() > 0 && i() < way().stops.length - 1}>
                            <button
                              type="button"
                              title={`Close ${city(id)}, and find another way`}
                              onClick={() => setClosed((all) => toggled(all, id))}
                            >
                              Close
                            </button>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ol>
                </>
              )}
            </Show>
          </Show>
          <Show when={closed().size > 0}>
            <div class="closed-list">
              <For each={[...closed()]}>
                {(id) => (
                  <button
                    type="button"
                    title={`Reopen ${city(id)}`}
                    onClick={() => setClosed((all) => toggled(all, id))}
                  >
                    {city(id)} is closed ✕
                  </button>
                )}
              </For>
            </div>
          </Show>
          <button type="button" class="surprise" onClick={surprise}>
            Surprise me
          </button>
        </div>
        <Graph />
      </div>

      <div class="legend" role="group" aria-label="Regions shown">
        <For each={REGIONS}>
          {(region) => (
            <button
              type="button"
              aria-pressed={!hidden().has(region.id) ? "true" : "false"}
              title={`${hidden().has(region.id) ? "Add" : "Remove"} the airports of ${region.label}`}
              onClick={() => {
                setSettled(false);
                setHidden((all) => toggled(all, region.id));
              }}
            >
              <span style={{ background: region.color }} />
              {region.label}
            </button>
          )}
        </For>
      </div>
      <ul class="hints">
        <li>Point at an airport to see where it flies</li>
        <li>Click two for the shortest way between them</li>
        <li>Close a stop and watch the way change</li>
        <li>Drag anything: the planes follow</li>
      </ul>
    </section>
  );
};
