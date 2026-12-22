import { expect, test } from "./page";

const spots = (cy: import("cytoscape").Core) =>
  new Set(cy.nodes().map((n) => `${Math.round(n.position("x"))},${Math.round(n.position("y"))}`))
    .size;

test("a graph in a hidden tab is laid out, and fitted, when the tab is shown", async ({
  open,
  page,
}) => {
  const graph = await open("HiddenTab");
  expect(await graph.read((cy) => cy.nodes().length)).toBe(3);

  await page.getByRole("button", { name: "Show" }).click();

  await expect.poll(() => graph.read(spots)).toBe(3);
  const inside = await graph.read((cy) => {
    const box = cy.elements().renderedBoundingBox();
    return box.x1 >= 0 && box.y1 >= 0 && box.x2 <= cy.width() && box.y2 <= cy.height();
  });
  expect(inside).toBe(true);
});

test("a graph can go while its layout is animating, and come back", async ({ open, page }) => {
  const graph = await open("Toggled");
  const toggle = page.getByRole("button", { name: "Toggle" });
  await toggle.click();
  await expect(page.locator("canvas")).toHaveCount(0);
  // Long enough for a frame of the old animation to have run into the destroyed renderer.
  await page.waitForTimeout(200);
  await toggle.click();
  expect(await graph.read((cy) => cy.nodes().length)).toBe(2);
});

test("an update is drawn once, however many elements it touches", async ({ open, page }) => {
  const graph = await open("Large");
  const draws = async (button: string) => {
    await page.waitForTimeout(200);
    await graph.read((cy) => {
      const counter = cy as unknown as { draws: number };
      counter.draws = 0;
      cy.removeListener("render");
      cy.on("render", () => counter.draws++);
    });
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.waitForTimeout(200);
    return graph.read((cy) => (cy as unknown as { draws: number }).draws);
  };

  expect(await draws("Write 1")).toBe(1);
  expect(await draws("Write 100")).toBe(1);
});
