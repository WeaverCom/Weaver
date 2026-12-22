// Display mode: the GM opens a window for the TV at the table, and it follows what the GM does.
import { expect, test } from "@playwright/test";

const nav = (page: import("@playwright/test").Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

test.use({ viewport: { width: 1280, height: 800 } });

test("the table display follows the GM: the campaign's name, then whose turn it is", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Table night");
  await page.getByRole("button", { name: "Create" }).click();

  const [tv] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Display for the table" }).click()]);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await expect(tv.getByRole("heading", { name: "Table night" })).toBeVisible();
  // Players' view only: none of the GM's tools.
  await expect(tv.getByRole("button", { name: "Share with players" })).toHaveCount(0);

  // The GM starts a fight: the TV shows the round and who's acting, without being touched.
  await page.getByRole("button", { name: /^Combat$/ }).click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page
    .getByRole("button", { name: /to the fight$/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Start the fight" }).click();
  await expect(tv.getByText("Round 1")).toBeVisible();
  await expect(tv.getByText(/Goblin Warrior/).first()).toBeVisible();
  await tv.screenshot({ path: "e2e-screenshots/display-fight.png" });
});
