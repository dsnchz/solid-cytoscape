import { createSignal } from "solid-js";

import { Flights } from "./flights/Flights";
import flightsSource from "./flights/Flights.tsx?raw";
import { Services } from "./services/Services";

const REPO = "https://github.com/dsnchz/solid-cytoscape";
const INSTALL = "npm install @dschz/solid-cytoscape cytoscape";

/** The part of the first graph's own source that declares it. */
const GRAPH_SOURCE = flightsSource
  .split("// #region graph\n")[1]!
  .split("  // #endregion")[0]!
  .replace(/^ {2}/gm, "")
  .trim();

const Install = () => {
  const [copied, setCopied] = createSignal(false);
  const copy = async () => {
    await navigator.clipboard.writeText(INSTALL);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button type="button" class="install" title="Copy" onClick={copy}>
      <code>{INSTALL}</code>
      <span>{copied() ? "Copied" : "Copy"}</span>
    </button>
  );
};

export const App = () => (
  <main>
    <header class="intro">
      <div>
        <h1>solid-cytoscape</h1>
        <p>
          Cytoscape.js graphs, written as Solid components. This is one graph of the world's
          flights: every airport is a <code>{"<Cytoscape.Node>"}</code>, every route a{" "}
          <code>{"<Cytoscape.Edge>"}</code>. Reshape it, take it apart, and close a hub.
        </p>
      </div>
      <nav>
        <a class="primary" href={REPO}>
          GitHub
        </a>
        <a href={`${REPO}/blob/main/playground/flights/Flights.tsx`}>See this graph's code</a>
        <Install />
      </nav>
    </header>

    <Flights />

    <div class="chapter">
      <h2>Break something</h2>
      <p>
        An online shop, with its requests on the move. Click a service to take it down: requests
        that need it turn back, and everything that depends on it feels it. Load, state and tags
        come from a store and a few memos.
      </p>
    </div>
    <Services />

    <div class="chapter">
      <h2>The flight network, in JSX</h2>
      <p>
        This is the source of the graph at the top, as it runs. There is no code that updates it:
        change a signal, and the elements that depend on it change.
      </p>
      <pre tabindex="0">
        <code>{GRAPH_SOURCE}</code>
      </pre>
    </div>

    <footer>
      Airports and routes: <a href="https://openflights.org/data">OpenFlights</a>, under the{" "}
      <a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a>. A
      selection of the busiest, with routes as of June 2014. Land: Natural Earth.
    </footer>
  </main>
);
