import { expect, test, type Page } from "@playwright/test";

/** Opens Weaver on a given day. */
async function openOn(page: Page, day: string) {
  await page.clock.setFixedTime(new Date(`${day}T12:00:00`));
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Settings/ })
    .click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Decoration" }).click();
}

test("festival days decorate Weaver by themselves, and can be turned off", async ({ page }) => {
  await openOn(page, "2026-12-23");
  const title = page.locator("header.selvedge");
  await expect(page.locator("html")).toHaveAttribute("data-festival", "christmas");
  // The page, the side bar and the gusts in front each have their scene, and none is in the way of a click.
  for (const on of ["page", "cloth", "front"]) await expect(page.locator(`[data-scene=${on}]`).last()).toHaveCSS("pointer-events", "none");
  const painted = () =>
    page.locator("[data-scene=page] canvas").evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n / (d.length / 4);
    });
  await expect.poll(painted).toBeGreaterThan(0.05);
  // Holding still: the same picture a while later, and nothing blows across.
  await page.getByRole("switch", { name: "Let them move" }).click();
  await expect(page.locator("[data-scene=front]")).toHaveCount(0);
  await page.waitForTimeout(1500);
  const picture = () => page.locator("[data-scene=page] canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await picture();
  await page.waitForTimeout(1500);
  expect((await picture()) === before, "the scene holds still").toBe(true);
  await expect(page.getByText("Now: Christmas")).toBeVisible();

  await page.getByRole("switch", { name: "Festive decorations" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
  await expect(page.locator("[data-scene]")).toHaveCount(0);
  await expect(title.locator("[data-motif=spool]")).toHaveCount(1);
  await page.getByRole("switch", { name: "Embroidery" }).click();
  await expect(title.locator("[data-motif]")).toHaveCount(0);

  // Kept after a reload, with the cloth set before the first paint.
  await page.getByRole("radio", { name: "Herringbone" }).check({ force: true });
  await page.getByRole("switch", { name: "Stitched edges" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-cloth", "herringbone");
  await expect(page.locator("html")).toHaveAttribute("data-stitches", "off");
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
});

test("an ordinary day has no festival, and says which comes next", async ({ page }) => {
  await openOn(page, "2026-07-15");
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
  await expect(page.getByText(/^Next: Halloween, .*24/)).toBeVisible();
  await page.getByRole("radio", { name: "Easter" }).check({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-festival", "easter");
  await expect(page.getByText("Easter, all year")).toBeVisible();
});
