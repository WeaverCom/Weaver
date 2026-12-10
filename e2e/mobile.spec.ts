// The website on a phone: every main screen fits the width (no sideways scrolling) and is usable through the
// menu. Screenshots of each screen go to the CI artifact.
import { expect, test, type Page } from "@playwright/test";

// Reduced motion so screenshots never catch a sheet or dialog halfway through its fade-in.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });

const shots = "e2e-screenshots";

async function go(page: Page, name: string) {
  await page.getByRole("button", { name: "Open menu" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
}

/** Nothing wider than the screen: the page itself never scrolls sideways. */
async function fits(page: Page, what: string) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll, `${what} is wider than the phone screen`).toBeLessThanOrEqual(width + 1);
}

test("main screens fit a phone", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page.getByRole("heading", { name: "Start a character" }).waitFor();
  await fits(page, "Welcome");
  await page.screenshot({ path: `${shots}/phone-welcome.png` });

  await page.getByRole("button", { name: "New character" }).last().click();
  await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();
  await fits(page, "Character builder");
  await page.screenshot({ path: `${shots}/phone-character.png`, fullPage: true });

  await page.getByRole("tab", { name: /Sheet/ }).click();
  await fits(page, "Character sheet");
  await page.screenshot({ path: `${shots}/phone-sheet.png`, fullPage: true });

  await go(page, "Compendium");
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Fireball");
  await fits(page, "Compendium");
  await page.getByRole("list", { name: "Results" }).getByRole("button").first().click();
  await expect(page.getByRole("dialog").getByText(/8d6/).first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/phone-compendium.png` });
  await page.keyboard.press("Escape");

  await go(page, "Campaigns");
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Phone test");
  await page.getByRole("button", { name: "Create" }).click();
  await fits(page, "Campaign");
  await page.getByRole("combobox", { name: "Campaign section" }).click();
  await page.getByRole("option", { name: "Combat" }).click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page
    .getByRole("button", { name: /to the fight/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("");
  await fits(page, "Combat");
  await page.screenshot({ path: `${shots}/phone-combat.png`, fullPage: true });

  for (const name of ["Packs", "Workshop", "Settings", "Help"]) {
    await go(page, name);
    await fits(page, name);
  }
  await page.screenshot({ path: `${shots}/phone-settings.png`, fullPage: true });
});
