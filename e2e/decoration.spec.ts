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
  await expect(title.locator("[data-motif=pine]")).toHaveCount(2);
  await expect(page.getByText("Now: Christmas")).toBeVisible();

  await page.getByRole("switch", { name: "Festive decorations" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-festival");
  await expect(title.locator("[data-motif=pine]")).toHaveCount(0);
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
