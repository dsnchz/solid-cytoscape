import { installDiagnosticsBridge } from "@solidjs/diagnostics/browser";
import { render } from "@solidjs/web";
import { type Component, createSignal } from "solid-js";

import * as examples from "./examples";
import * as scenarios from "./scenarios";

declare global {
  interface Window {
    /** Renders a page: an example from the documentation, or a scenario of its own. */
    show: (name: string) => void;
    /** Hands new data to the examples that take some. */
    setServices: (services: { id: string; load: number }[]) => void;
  }
}

installDiagnosticsBridge();

const [services, setServices] = createSignal([
  { id: "s1", load: 1 },
  { id: "s2", load: 1 },
]);

let requests = 0;
/** Fails the first time, as a server that is down for a moment. */
const load = () =>
  requests++ === 0
    ? Promise.reject(new Error("offline"))
    : Promise.resolve([{ data: { id: "loaded" } }]);

const pages: Record<string, Component> = {
  ...(examples as unknown as Record<string, Component>),
  ...scenarios,
  AsyncExample: () => <examples.AsyncExample load={load} />,
  DerivedExample: () => <examples.DerivedExample links={{ a: ["b", "c"], b: ["c"], c: [] }} />,
  ProjectionExample: () => <examples.ProjectionExample services={services()} />,
};

window.setServices = setServices;
window.show = (name) => {
  const Page = pages[name];
  if (!Page) throw new Error(`There is no page ${name}`);
  render(() => <Page />, document.getElementById("root")!);
};
