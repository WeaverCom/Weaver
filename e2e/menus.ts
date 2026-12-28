// The menus phones have instead of side lists (src/ui/PhoneMenu.tsx).
import { expect, type Locator, type Page } from "@playwright/test";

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

/** The list of your characters, with what makes, brings in and saves them: under an arrow on computers, in the menu on phones. */
export async function characterList(page: Page) {
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    await page.getByRole("button", { name: "Open menu" }).click();
    return page.getByRole("dialog", { name: "Menu" });
  }
  await page.getByRole("button", { name: "Your characters", exact: true }).click();
  return page.getByRole("dialog", { name: "Your characters" });
}

/** Opens a character from that list. */
export async function openCharacter(page: Page, name: RegExp) {
  await (await characterList(page)).getByRole("button", { name }).first().click();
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

/** Opens a campaign's section on a computer: a word on the page, or one under "More". */
export async function campaignSection(page: Page, name: string) {
  const nav = page.getByRole("navigation", { name: "Campaign sections" });
  const word = nav.getByRole("button", { name, exact: true });
  await expect(nav).toBeVisible();
  // A window that was just made wider shows a phone's bar for a moment, which has another "More".
  const more = nav.getByRole("button", { name: "More", exact: true }).and(page.locator(":not([data-places])"));
  await expect(word.or(more).first()).toBeVisible();
  if (await word.count()) return word.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

/** Makes a new character with the button in `from`, choosing the rules first. */
export async function newCharacter(page: Page, { rules = /2024/, from = page }: { rules?: RegExp; from?: Page | Locator } = {}) {
  await from.getByRole("button", { name: "New character" }).last().click();
  await pickRules(page, rules);
}

export const pickRules = (page: Page, rules = /2024/) => page.getByRole("list", { name: "Choose the rules" }).getByRole("button", { name: rules }).click();
