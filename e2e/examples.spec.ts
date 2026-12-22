import type cytoscape from "cytoscape";

import { CORNER, expect, test } from "./page";

/** The examples of README.md and llms.txt, doing what they say (see scripts/extract-examples.ts). */

test("TapExample", async ({ open }) => {
  const graph = await open("TapExample");
  await graph.tap("bob");
  await expect(graph.output).toHaveText("bob");
  await graph.tap(CORNER);
  await expect(graph.output).toHaveText("nothing");
});

test("OwnEventsExample", async ({ open }) => {
  const graph = await open("OwnEventsExample");
  await graph.tap("bob");
  await expect(graph.output).toHaveText("555-0199");
});

test("SelectionExample", async ({ open, page }) => {
  const graph = await open("SelectionExample");
  await graph.tap("ann");
  await expect(graph.output).toHaveText("ann");
  await page.getByRole("button", { name: "Select Bob" }).click();
  await expect(graph.output).toHaveText("bob");
  expect(await graph.read((cy) => cy.$(":selected").map((e) => e.id()))).toEqual(["bob"]);
});

test("HoverExample", async ({ open }) => {
  const graph = await open("HoverExample");
  const dimmed = () => graph.read((cy) => cy.$(".dim").map((e) => e.id()));
  await graph.hover("ann");
  await expect.poll(dimmed).toEqual(["cat"]);
  await graph.hover(CORNER);
  await expect.poll(dimmed).toEqual([]);
});

test("MenuExample", async ({ open, page }) => {
  const graph = await open("MenuExample");
  await graph.tap("ann", { button: "right" });
  await expect(page.getByRole("button", { name: "Hide ann" })).toBeVisible();
  await graph.tap(CORNER);
  await expect(page.locator("menu")).toHaveCount(0);
});

test("EditorExample", async ({ open, page }) => {
  const graph = await open("EditorExample");
  const { x, y } = await graph.at({ x: 200, y: 200 });
  await page.mouse.dblclick(x, y);
  await expect(graph.output).toHaveText("n0@100 n1@200");
  await graph.drag("n0", 50, 20);
  await expect(graph.output).toHaveText("n0@150 n1@200");
  await graph.tap("n1", { modifiers: ["Shift"] });
  await expect(graph.output).toHaveText("n0@150");
  expect(await graph.read((cy) => cy.nodes().length)).toBe(1);
});

test("ExtensionExample", async ({ open }) => {
  const graph = await open("ExtensionExample");
  // What cytoscape-edgehandles does when the user has drawn an edge.
  await graph.read((cy) => {
    const [x, y] = [cy.add({ data: { id: "x" } }), cy.add({ data: { id: "y" } })];
    cy.emit("ehcomplete", [x, y, cy.add({ data: { source: "x", target: "y" } })]);
  });
  await expect(graph.output).toHaveText("x to y");
  expect(await graph.read((cy) => cy.edges().length)).toBe(0);
});

test("StateExample", async ({ open, page }) => {
  const graph = await open("StateExample");
  const tooltip = page.locator(".tooltip");
  await graph.tap("bob");
  await expect(graph.output).toHaveText(/, 1 selected$/);
  await expect(tooltip).toHaveText("bob");

  const before = (await tooltip.boundingBox())!;
  await graph.drag("bob", -40, 30);
  await expect
    .poll(async () => {
      const { x, y } = (await tooltip.boundingBox())!;
      return [Math.round(x - before.x), Math.round(y - before.y)];
    })
    .toEqual([-40, 30]);

  await graph.read((cy) => void cy.zoom(0.5));
  await expect(graph.output).toHaveText(/^50%/);
  await page.getByRole("button", { name: "Fit" }).click();
  await expect(graph.output).not.toHaveText(/^50%/);
});

test("StoreExample", async ({ open, page }) => {
  const graph = await open("StoreExample");
  await page.getByRole("button", { name: "Heat" }).click();
  await expect
    .poll(() => graph.read((cy) => cy.nodes().map((n) => n.style("background-color") as string)))
    .toEqual(["rgba(255, 0, 0, 1)", "rgba(0, 0, 255, 1)"]);
});

test("ProjectionExample", async ({ open, page }) => {
  const graph = await open("ProjectionExample");
  await page.evaluate(() =>
    window.setServices([
      { id: "s2", load: 9 },
      { id: "s3", load: 1 },
    ]),
  );
  await expect
    .poll(() =>
      graph.read((cy) =>
        cy
          .nodes()
          .map((n) => `${n.id()} ${n.data("load")}`)
          .sort(),
      ),
    )
    .toEqual(["s2 9", "s3 1"]);
});

test("AsyncExample", async ({ open, page }) => {
  const graph = await open("AsyncExample");
  await page.getByRole("button", { name: "Retry: Error: offline" }).click();
  await expect(page.locator(".solid-cytoscape")).toBeVisible();
  await expect.poll(() => graph.read((cy) => cy.nodes().map((n) => n.id()))).toEqual(["loaded"]);
});

test("LayoutExample", async ({ open, page }) => {
  const graph = await open("LayoutExample");
  await page.getByRole("button", { name: "As a tree" }).click();
  // "a" above "b" and "c", which are level.
  await expect
    .poll(() =>
      graph.read((cy) => {
        const [a, b, c] = ["a", "b", "c"].map((id) => Math.round(cy.$id(id).position("y")));
        return a! < b! && b === c && !cy.nodes().is(":animated");
      }),
    )
    .toBe(true);
});

test("AlgorithmExample", async ({ open, page }) => {
  const graph = await open("AlgorithmExample");
  await page.getByRole("button", { name: "Shortest path" }).click();
  expect(await graph.read((cy) => cy.$("edge.path").map((e) => e.id()))).toEqual(["ab", "bc"]);
});

const EDGES = (cy: cytoscape.Core) =>
  cy
    .edges()
    .map((e) => `${e.data("source")} > ${e.data("target")}`)
    .sort();

test("RelationalExample", async ({ open }) => {
  const graph = await open("RelationalExample");
  expect(await graph.read(EDGES)).toEqual([
    "customer:1 > order:1",
    "customer:2 > order:2",
    "order:1 > product:tea",
    "order:2 > product:jam",
    "order:2 > product:tea",
  ]);
  expect(await graph.read((cy) => cy.nodes().length)).toBe(6);
  // The layout follows the relations: customers above orders above products.
  const rows = await graph.read((cy) =>
    ["customer:1", "order:1", "product:tea"].map((id) => cy.$id(id).position("y")),
  );
  expect(rows).toEqual([...rows].sort((a, b) => a - b));
  expect(new Set(rows).size).toBe(3);
});

test("NestedExample", async ({ open }) => {
  const graph = await open("NestedExample");
  expect(await graph.read(EDGES)).toEqual(["o1 > tea", "o2 > jam", "o2 > tea"]);
  expect(await graph.read((cy) => cy.nodes().length)).toBe(4);
});

test("SelfReferenceExample", async ({ open }) => {
  const graph = await open("SelfReferenceExample");
  expect(await graph.read(EDGES)).toEqual(["ann > bob", "ann > cat"]);
});

test("DerivedExample", async ({ open }) => {
  const graph = await open("DerivedExample");
  expect(await graph.read(EDGES)).toEqual(["a > b", "a > c", "b > c"]);
});

test("AccessibleExample", async ({ open, page }) => {
  const graph = await open("AccessibleExample");

  await expect(
    page.getByRole("img", { name: "The order service calls the payment service" }),
  ).toBeVisible();
  expect(await graph.read((cy) => cy.edges().length)).toBe(1);
});
