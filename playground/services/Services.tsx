import type cytoscape from "cytoscape";
import { createMemo, createSignal, createStore, For, Show } from "solid-js";

import { Cytoscape, useCytoscapeState } from "../../src";
import { leaveSwipes, STILL, TOUCH } from "../shared/startCanvas";
import { iconUrl } from "./icons";
import { STYLESHEET } from "./theme";
import { LINKS, placeByTeam, reach, SERVICES, TEAMS } from "./topology";
import { type Report, Traffic } from "./Traffic";

const NAME = new Map(SERVICES.map((s) => [s.id, s.label]));
const PORTRAIT = matchMedia("(max-width: 800px)").matches;

const LAYOUT: cytoscape.LayoutOptions = {
  name: "preset",
  positions: placeByTeam(PORTRAIT),
  animate: !STILL,
  animationDuration: 900,
  padding: 16,
};

/** Says at a service that it is down, and what that means for the others. */
const DownTag = (props: { id: string; affected: number; onRepair: () => void }) => {
  const at = useCytoscapeState("position pan zoom resize", (cy) => ({
    ...cy.$id(props.id).renderedPosition(),
    width: cy.width(),
  }));
  return (
    <div
      class="down-tag"
      style={{ left: `${Math.min(Math.max(at().x, 95), at().width - 95)}px`, top: `${at().y}px` }}
    >
      <span>
        <strong>{NAME.get(props.id)} is down</strong>
        {props.affected} affected
      </span>
      <button type="button" onClick={() => props.onRepair()}>
        Repair
      </button>
    </div>
  );
};

export const Services = () => {
  const [services, setServices] = createStore(SERVICES.map((s) => ({ ...s, load: 0 })));
  const [down, setDown] = createSignal<ReadonlySet<string>>(new Set());
  const [hovered, setHovered] = createSignal<string>();
  const [served, setServed] = createSignal(0);
  const [failed, setFailed] = createSignal(0);

  const toggle = (id: string) =>
    setDown((all) => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Who feels it, and how many calls away the failure is. */
  const hit = createMemo(() => reach(down(), "up"));
  const traced = createMemo(() => {
    const id = hovered();
    if (id === undefined) return undefined;
    const [up, along] = [reach([id], "up"), reach([id], "down")];
    return {
      services: new Set([...up.keys(), ...along.keys()]),
      links: new Set(
        LINKS.filter(
          (l) =>
            (up.has(l.source) && up.has(l.target)) || (along.has(l.source) && along.has(l.target)),
        ).map((l) => l.id),
      ),
    };
  });

  const report = (now: Report) => {
    // One write to the store for each service that got busier or calmer: that many nodes change.
    setServices((all) => {
      for (const service of all) {
        const load = Math.min((now.calls.get(service.id) ?? 0) * 9, 100);
        service.load = Math.round(service.load * 0.6 + load * 0.4);
      }
    });
    setServed((n) => n + now.served);
    setFailed((n) => n + now.failed);
  };
  const breakOne = () => {
    const open = SERVICES.filter((s) => !down().has(s.id) && s.team !== "clients");
    if (open.length > 0) toggle(open[Math.floor(Math.random() * open.length)]!.id);
  };

  return (
    <section class="stage">
      <div class="toolbar">
        <button type="button" class="danger" onClick={breakOne}>
          Break something
        </button>
        <button
          type="button"
          disabled={down().size === 0}
          onClick={() => setDown(new Set<string>())}
        >
          Repair everything
        </button>
        <dl class="stats">
          <div>
            <dt>requests served</dt>
            <dd>{served()}</dd>
          </div>
          <div>
            <dt>failed</dt>
            <dd class={failed() > 0 ? "bad" : "good"}>{failed()}</dd>
          </div>
          <div>
            <dt>services affected</dt>
            <dd class={hit().size > 0 ? "bad" : "good"}>
              {hit().size} of {SERVICES.length}
            </dd>
          </div>
        </dl>
      </div>
      <Cytoscape
        class="services-graph"
        ref={leaveSwipes}
        role="group"
        aria-label={`${SERVICES.length} services of an online shop. ${down().size} down, ${hit().size} affected.`}
        stylesheet={STYLESHEET}
        layout={LAYOUT}
        relayout={false}
        userZoomingEnabled={false}
        userPanningEnabled={false}
        boxSelectionEnabled={false}
        autounselectify
        autoungrabify={TOUCH}
        onCreate={(cy) => void cy.on("resize", () => cy.fit(undefined, 16))}
        events={{
          "tap node": (event) => toggle(event.target.id()),
          "mouseover node": (event) => setHovered(event.target.id()),
          "mouseout node": () => setHovered(undefined),
        }}
      >
        <For each={TEAMS}>
          {(team) => (
            <Cytoscape.Node id={team.id} data={{ label: team.label }} classes="team">
              <For each={services.filter((s) => s.team === team.id)}>
                {(service) => (
                  <Cytoscape.Node
                    id={service.id}
                    data={{ label: service.label, icon: iconUrl(service.icon), load: service.load }}
                    classes={[
                      down().has(service.id)
                        ? "down"
                        : hit().has(service.id)
                          ? `hit hop${hit().get(service.id)}`
                          : "",
                      traced()?.services.has(service.id) === false ? "dim" : "",
                    ].flatMap((names) => names.split(" "))}
                  />
                )}
              </For>
            </Cytoscape.Node>
          )}
        </For>
        <For each={LINKS}>
          {(link) => (
            <Cytoscape.Edge
              id={link.id}
              source={link.source}
              target={link.target}
              classes={[
                down().has(link.target) ? "down" : hit().has(link.target) ? "hit" : "",
                traced() ? (traced()!.links.has(link.id) ? "traced" : "dim") : "",
              ]}
            />
          )}
        </For>

        <Traffic down={down()} traced={traced()?.links} onReport={report} />
        <For each={[...down()]}>
          {(id) => (
            <DownTag id={id} affected={reach([id], "up").size - 1} onRepair={() => toggle(id)} />
          )}
        </For>
        <Show when={hovered() && !down().has(hovered()!)}>
          <p class="corner-note">Click to break {NAME.get(hovered()!)}</p>
        </Show>
      </Cytoscape>
    </section>
  );
};
