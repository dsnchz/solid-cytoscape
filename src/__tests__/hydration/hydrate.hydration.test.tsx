import { existsSync, readFileSync } from "node:fs";

import { waitFor } from "@solidjs/testing-library";
import { hydrate } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";

import { artifactPath } from "./artifacts";
import { scenarios } from "./scenarios";

/**
 * Client half of the hydration lane (vite.config.hydration.ts): hydrates the markup
 * render.hydration.server.test.tsx wrote, with the hydratable client build of the same source.
 */

const loadArtifact = (name: string): string => {
  const file = artifactPath(name);
  if (!existsSync(file)) {
    throw new Error(`Missing server markup for "${name}": run bun run test:hydration.`);
  }
  return readFileSync(file, "utf-8");
};

describe("hydration lane: client hydrate", () => {
  let dispose: (() => void) | undefined;
  let host: HTMLDivElement | undefined;
  afterEach(() => {
    dispose?.();
    dispose = undefined;
    host?.remove();
  });

  for (const make of scenarios) {
    const scenario = make();
    test(scenario.name, async () => {
      const current = document.createElement("div");
      host = current;
      document.body.appendChild(current);
      // The bootstrap the hydration script installs in a real page.
      Reflect.set(globalThis, "_$HY", { events: [], completed: new WeakSet(), r: {}, fe() {} });
      current.innerHTML = loadArtifact(scenario.name);
      // A browser runs the server's inline scripts; those inserted with innerHTML never run.
      for (const script of current.querySelectorAll("script")) {
        new Function(script.textContent ?? "")();
      }
      const serverElements = [...current.querySelectorAll("main, article, h2, p, div")];

      const warn = vi.spyOn(console, "warn");
      const error = vi.spyOn(console, "error");
      try {
        dispose = hydrate(() => <scenario.App />, current);
        flush();
        await waitFor(() =>
          expect(
            scenario.graphs[0]
              ?.elements()
              .map((element) => element.id())
              .sort(),
          ).toEqual(scenario.ids),
        );
        expect(scenario.graphs).toHaveLength(1);

        // The server's elements are the live ones, and the graph is in its server-rendered div.
        expect([...current.querySelectorAll("main, article, h2, p, div")]).toEqual(serverElements);
        for (const text of scenario.serverText) expect(current.textContent).toContain(text);
        const { clientText } = scenario;
        if (clientText) {
          await waitFor(() =>
            expect(current.querySelector("output")).toHaveTextContent(clientText),
          );
        }

        // The hydrated graph is live.
        scenario.relabel("Hydrated");
        flush();
        expect(scenario.graphs[0]!.$id("a").data("label")).toBe("Hydrated");

        expect(warn.mock.calls.map((args) => String(args[0]))).toEqual([]);
        expect(error.mock.calls.map((args) => String(args[0]))).toEqual([]);
      } finally {
        warn.mockRestore();
        error.mockRestore();
      }
    });
  }
});
