import { renderToStream, renderToString } from "@solidjs/web";
import { createMemo } from "solid-js";
import { expect, test } from "vitest";

import { Cytoscape, useCytoscape } from "../index";
import type { GraphElements } from "../types";

test("renders the outer element, and nothing of the graph", () => {
  const html = renderToString(() => (
    <Cytoscape
      class="server"
      role="img"
      aria-label="Two services"
      style={{ height: "300px" }}
      elements={[{ data: { id: "a" } }]}
      events={{ tap: () => {} }}
    >
      <Cytoscape.Node id="b" data={{ label: "secret label" }} />
    </Cytoscape>
  ));

  expect(html).toContain('class="solid-cytoscape server"');
  expect(html).toContain("height:300px");
  expect(html).toContain('aria-label="Two services"');
  expect(html).not.toContain("<canvas");
  expect(html).not.toContain("secret label");
});

test("content that waits for the instance is left to the client", () => {
  const Zoom = () => {
    const cy = useCytoscape();
    return <output>{cy().zoom()}</output>;
  };

  const html = renderToString(() => (
    <Cytoscape>
      <Zoom />
    </Cytoscape>
  ));

  expect(html).toContain("solid-cytoscape-overlay");
  expect(html).not.toContain("<output");
});

test("a streamed render waits for async elements, and sends them once", async () => {
  const request = Promise.withResolvers<GraphElements>();
  const App = () => {
    const elements = createMemo(() => request.promise);
    return <Cytoscape elements={elements()} />;
  };

  const rendered = Promise.withResolvers<string>();
  let html = "";
  renderToStream(() => <App />).pipe({
    write: (chunk: string) => (html += chunk),
    end: () => rendered.resolve(html),
  });
  request.resolve([{ data: { id: "streamed-node" } }]);
  await rendered.promise;

  expect(html.split("streamed-node")).toHaveLength(2);
});
