// The menus phones have instead of side lists (src/ui/PhoneMenu.tsx).
import { expect, type Page } from "@playwright/test";

const panel = (page: Page) => page.getByRole("dialog").filter({ has: page.locator("[data-place]") });

async function open(page: Page, menu: string) {
  const button =
    menu === "Campaign section"
      ? page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "More", exact: true })
      : page.getByRole("button", { name: new RegExp(`^${menu}:`) });
  await button.click();
  await expect(panel(page)).toBeVisible();
  // Slid into place, so that what's measured or looked at is where it stays.
  await panel(page).evaluate((e) => Promise.allSettled(e.getAnimations({ subtree: true }).map((a) => a.finished)));
}

/** Picks a place by its whole text, or by a pattern in it. */
export async function pickPlace(page: Page, menu: string, place: string | RegExp) {
  await open(page, menu);
  const exact = typeof place === "string" ? new RegExp(`^${place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) : place;
  await panel(page).locator("[data-place]").filter({ hasText: exact }).first().click();
  await expect(panel(page)).toHaveCount(0);
}

/** Every place a menu has, as its whole text. `look` runs while it's open. */
export async function placesOf(page: Page, menu: string, look?: () => Promise<void>): Promise<string[]> {
  await open(page, menu);
  const names = await panel(page).locator("[data-place]").allTextContents();
  await look?.();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  return names;
}
