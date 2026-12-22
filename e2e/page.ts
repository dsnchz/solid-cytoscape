import { type Page, test as base } from "@playwright/test";
import { expect } from "@playwright/test";
import type { DiagnosticsArtifact } from "@solidjs/diagnostics";
import { captureBrowserArtifact } from "@solidjs/diagnostics/playwright";
import type cytoscape from "cytoscape";

type Container = Element & { readonly _cyreg: { readonly cy: cytoscape.Core } };
type Gesture = { readonly button?: "left" | "right"; readonly modifiers?: "Shift"[] };

/** The graph on the page, by what a user can do to it and by what is in it. */
export class GraphPage {
  constructor(readonly page: Page) {}

  /** Reads something from the Cytoscape instance. */
  read<T>(fn: (cy: cytoscape.Core) => T): Promise<T> {
    return this.page.evaluate((code) => {
      const { cy } = (document.querySelector(".solid-cytoscape > div") as Container)._cyreg;
      return (0, eval)(`(${code})`)(cy) as T;
    }, fn.toString());
  }

  /** Where a node is on the page, or a point of the background: pixels in the graph. */
  async at(target: string | { x: number; y: number }) {
    const box = (await this.page.locator(".solid-cytoscape").boundingBox())!;
    const point =
      typeof target === "string"
        ? await this.page.evaluate((id) => {
            const { cy } = (document.querySelector(".solid-cytoscape > div") as Container)._cyreg;
            return { ...(cy.$id(id) as cytoscape.NodeSingular).renderedPosition() };
          }, target)
        : target;
    return { x: box.x + point.x, y: box.y + point.y };
  }

  async tap(target: string | { x: number; y: number }, { button, modifiers = [] }: Gesture = {}) {
    const { x, y } = await this.at(target);
    await this.page.mouse.move(x, y);
    for (const key of modifiers) await this.page.keyboard.down(key);
    await this.page.mouse.click(x, y, { button });
    for (const key of modifiers) await this.page.keyboard.up(key);
  }

  async hover(target: string | { x: number; y: number }) {
    const { x, y } = await this.at(target);
    await this.page.mouse.move(x, y, { steps: 3 });
  }

  async drag(id: string, dx: number, dy: number) {
    const { x, y } = await this.at(id);
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + dx, y + dy, { steps: 5 });
    await this.page.mouse.up();
  }

  get output() {
    return this.page.locator("output");
  }
}

/** The background of a graph, away from the nodes the layouts of the examples place. */
export const CORNER = { x: 6, y: 294 };

/**
 * `open` renders a page and hands over its graph. When the test is done, Solid's diagnostics over
 * all of it, from the first render to the last gesture, and the browser's console have to be clean.
 */
export const test = base.extend<{
  open: (name: string) => Promise<GraphPage>;
  /** Codes of diagnostics that a test expects. */
  expected: string[];
}>({
  expected: [[], { option: true }],
  open: async ({ page, expected }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (message) => {
      if (["warning", "error"].includes(message.type())) problems.push(message.text());
    });
    await page.goto("/");
    await page.waitForFunction(() => "show" in window);

    const { artifact }: { artifact: DiagnosticsArtifact } = await captureBrowserArtifact(page, () =>
      use(async (name) => {
        await page.evaluate((name) => window.show(name), name);
        return new GraphPage(page);
      }),
    );

    // Content above a graph waits for it, for less than a frame: Solid notes that, as information.
    const codes = artifact.diagnostics.map((diagnostic) => diagnostic.code as string);
    expect([...new Set(codes)].filter((code) => code !== "FALLBACK_FLASH").sort()).toEqual(
      expected,
    );
    expect(problems).toEqual([]);
  },
});

export { expect };
