import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** Making a game of one's own in the Workshop: naming it, adding pieces, designing and trying it out. */

mkdirSync("e2e-screenshots", { recursive: true });
const phone = { width: 360, height: 740 };

async function openWorkshop(page: Page) {
  await page.goto("./");
  const menu = page.getByRole("button", { name: "Open menu" });
  await expect(page.getByRole("main")).toBeVisible();
  if (page.viewportSize()!.width < 768) await menu.click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Workshop/ })
    .click();
}

async function newRuleset(page: Page, name: string) {
  await page.getByRole("button", { name: "New ruleset" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Create ruleset" }).click();
  await expect(page.getByRole("heading", { name: `The game: ${name}` })).toBeVisible();
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("a ruleset can be called just “a”, and says what's missing without a name", async ({ page }) => {
  await openWorkshop(page);
  await page.getByRole("button", { name: "New ruleset" }).click();
  await page.getByRole("button", { name: "Create ruleset" }).click();
  await expect(page.getByText("Give it a name first.")).toBeVisible();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("a");
  await page.getByRole("button", { name: "Create ruleset" }).click();
  await expect(page.getByRole("heading", { name: "The game: a" })).toBeVisible();
});

test("a license that isn't in the list can be written", async ({ page }) => {
  await openWorkshop(page);
  await newRuleset(page, "Licensed");
  await page.getByRole("combobox", { name: "License" }).click();
  await page.getByRole("option", { name: "Other…" }).click();
  await page.getByRole("textbox", { name: "Name of the license" }).fill("Table rules only");
  await page.getByRole("textbox", { name: "Name of the license" }).blur();
  await page.waitForTimeout(1500);
  await page.reload();
  await openWorkshop(page);
  await expect(page.getByRole("textbox", { name: "Name of the license" })).toHaveValue("Table rules only");
});

for (const [size, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", phone],
] as const) {
  test(`a game is designed and tried out on a ${size}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openWorkshop(page);
    await newRuleset(page, "Moonfall");
    const shot = (name: string) => page.screenshot({ path: `e2e-screenshots/ruleset-${size}-${name}.png` });
    await shot("start");
    await page.getByRole("button", { name: /^Magic and mana/ }).click();
    await page.getByRole("button", { name: /^Luck/ }).click();
    const tryIt = page.getByRole("region", { name: "Try it" });
    await expect(tryIt.getByText("Mana", { exact: true }).first()).toBeVisible();
    expect(await fits(page)).toBe(true);

    const part = (name: string) => page.getByRole("tablist", { name: "Parts of the game" }).getByRole("tab", { name, exact: true }).click();
    // A number of one's own, by name, with a formula that says what it gives.
    await part("Numbers");
    await page.getByRole("textbox", { name: "Name of the new one: Derived" }).fill("Night sight");
    await page.getByRole("textbox", { name: "Name of the new one: Derived" }).press("Enter");
    await page.getByRole("textbox", { name: "Formula" }).fill("2 + 3");
    await expect(page.getByText("Now: 5")).toBeVisible();
    await expect(tryIt.getByText("Night sight").first()).toBeVisible();
    await page.getByRole("textbox", { name: "Formula" }).fill("2 + @ghost");
    await expect(page.getByText(/@ghost/).first()).toBeVisible();
    await page.getByRole("textbox", { name: "Formula" }).fill("2 + 3");
    await shot("numbers");
    expect(await fits(page)).toBe(true);

    // A new spell, straight from the choices.
    await part("Choices");
    await page.getByRole("textbox", { name: "Name of the new option of Spells" }).fill("Moonbeam");
    await page.getByRole("textbox", { name: "Name of the new option of Spells" }).press("Enter");
    await shot("choices");
    expect(await fits(page)).toBe(true);

    // The made-up character picks a spell and casts it: it costs mana and rolls.
    await tryIt.getByRole("tab", { name: "Build" }).click();
    await tryIt.getByRole("listitem").filter({ hasText: "Spark" }).getByRole("button", { name: "Choose" }).click();
    await tryIt.getByRole("tab", { name: "Sheet" }).click();
    await shot("try");
    await tryIt.getByRole("button", { name: "Use (1 Mana)" }).click();
    const tray = page.getByRole("region", { name: "Dice tray" });
    await expect(tray.getByText(/Mana −1|Spark/).first()).toBeVisible();
    await shot("rolled");
    await tray.getByRole("button", { name: "Close the dice tray" }).click();
    for (const name of ["Stats", "Tracks", "Rolls", "Skills", "Levels", "Fields", "Sheet", "GM's table"]) {
      await part(name);
      await shot(name.toLowerCase().replace(/\W+/g, "-"));
      expect(await fits(page), name).toBe(true);
    }

    // All of it was saved.
    await page.waitForTimeout(1500);
    await page.reload();
    await openWorkshop(page);
    await part("Choices");
    await expect(page.getByRole("button", { name: "Moonbeam", exact: true })).toBeVisible();
    await part("Numbers");
    await expect(page.getByRole("button", { name: /^Night sight/ })).toBeVisible();
    // Entries for the game, edited on their own, know its parts too.
    await expect(page.getByRole("heading", { name: "Entries (4)" })).toBeVisible();
    await page.getByRole("button", { name: "Changes in a game system" }).last().click();
    await expect(page.getByRole("combobox", { name: "Applies to" }).last()).toBeVisible();
  });
}
