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
const festive = (page: Page) => page.getByRole("switch", { name: "Festive decorations" });

test("festival days decorate Weaver by themselves once turned on", async ({ page }) => {
  await openOn(page, "2026-12-23");
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
  await expect(page.locator("[data-scene]")).toHaveCount(0);
  await festive(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-festival", "christmas");
  // The page and the gusts each have their scene: behind everything else, and never in the way of a click.
  for (const on of ["page", "gust"]) {
    await expect(page.locator(`[data-scene=${on}]`).last()).toHaveCSS("pointer-events", "none");
    await expect(page.locator(`[data-scene=${on}]`).last()).toHaveCSS("z-index", "-10");
  }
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
  await expect(page.locator("[data-scene=gust]")).toHaveCount(0);
  await page.waitForTimeout(1500);
  const picture = () => page.locator("[data-scene=page] canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await picture();
  await page.waitForTimeout(1500);
  expect((await picture()) === before, "the scene holds still").toBe(true);
  await expect(page.getByText("Now: Christmas")).toBeVisible();

  await festive(page).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
  await expect(page.locator("[data-scene]")).toHaveCount(0);

  // Kept after a reload, with the cloth set before the first paint.
  await page.getByRole("radio", { name: "Herringbone" }).check({ force: true });
  await page.getByRole("switch", { name: "Stitched edges" }).click();
  await page.getByRole("switch", { name: "Embroidery" }).click();
  await page.reload();
  // The first page keeps its title, without the creature.
  await expect(page.locator("[data-stitched=title]")).toBeVisible();
  await expect(page.locator("[data-stitched=bird]")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-cloth", "herringbone");
  await expect(page.locator("html")).toHaveAttribute("data-stitches", "on");
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
});

test("an ordinary day has no festival, and says which comes next", async ({ page }) => {
  await openOn(page, "2026-07-15");
  await festive(page).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
  await expect(page.getByText(/^Next: Halloween, .*24/)).toBeVisible();
  await page.getByRole("radio", { name: "Easter" }).check({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-festival", "easter");
  await expect(page.getByText("Easter, all year")).toBeVisible();
});

test("on a phone the festive scene holds together while the page scrolls and the address bar comes and goes", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date("2026-12-23T12:00:00"));
  // Without the notices, so the first page is short.
  await page.addInitScript(() => {
    localStorage.setItem("weaver.webNoticeSeen", "1");
    localStorage.setItem("weaver.installHint", "dismissed");
    localStorage.setItem("weaver.appearance", JSON.stringify({ version: 2, festive: "auto" }));
  });
  // Tall enough for the whole first page.
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto("./");
  const canvas = (part: string) => page.locator(`[data-scene=${part}] canvas`);
  /** How much of a part of the scene is painted. */
  const painted = (part: string) =>
    canvas(part).evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
      return n / (d.length / 4);
    });
  // A short page, with no words near its end: the land is there all the same, at the bottom of the screen.
  await expect.poll(() => painted("land")).toBeGreaterThan(0.3);
  const box = (await canvas("land").boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(900);
  await page.setViewportSize({ width: 360, height: 640 });

  const go = async (name: RegExp) => {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();
  };
  // A long page: panels cover the scene, so nothing is wiped behind them, and what hangs scrolls away with the title.
  await go(/^Settings/);
  await expect(page.getByRole("button", { name: /^Settings:/ })).toBeVisible();
  await page.waitForTimeout(1500);
  const land = await canvas("land").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const top = (await canvas("top").boundingBox())!.y;
  await page.evaluate(() => window.scrollBy(0, 300));
  await expect.poll(async () => Math.round((await canvas("top").boundingBox())!.y)).toBe(Math.round(top - 300));
  await page.waitForTimeout(1300);
  expect((await canvas("land").evaluate((c: HTMLCanvasElement) => c.toDataURL())) === land, "scrolling leaves the land as it was").toBe(true);

  // The menu's scene stays inside the menu, scrolls with it and isn't cut anew on the way.
  // A low window, where the menu has more than fits.
  await page.setViewportSize({ width: 360, height: 540 });
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("dialog");
  const scene = menu.locator("[data-scene=cloth]");
  await page.waitForTimeout(600);
  const [m, c] = [(await menu.boundingBox())!, (await scene.boundingBox())!];
  expect(c.x).toBeGreaterThanOrEqual(m.x);
  expect(c.x + c.width).toBeLessThanOrEqual(m.x + m.width + 1);
  const moved = await menu.evaluate((e) => {
    e.scrollTop = 9999;
    return e.scrollTop;
  });
  expect(moved).toBeGreaterThan(20);
  expect(Math.round((await scene.boundingBox())!.y)).toBe(Math.round(c.y - moved));
  // The land has the room under the last button to itself.
  const last = (await menu.getByText("Import file").boundingBox())!;
  const end = (await scene.boundingBox())!;
  expect(end.y + end.height - (last.y + last.height)).toBeGreaterThan(80);
  await context.close();
});
