import { expect, test } from "@playwright/test";
import { newCharacter } from "./menus";

const nav = (page: import("@playwright/test").Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

test("Ctrl+Z and the Undo button take back a campaign change, Ctrl+Shift+Z does it again", async ({ page }) => {
  await page.goto("./");
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Undo campaign");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: /^Combat$/ }).click();

  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page
    .getByRole("button", { name: /to the fight$/ })
    .first()
    .click();
  const goblin = page.getByRole("listitem").filter({ hasText: "Goblin Warrior" }).first();
  await expect(goblin).toBeVisible();
  // Clear the search (its results list the goblin too), then click out of the box so the keys reach the page.
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("");
  await page.getByText("You're the GM").first().click();
  await page.keyboard.press("Control+z");
  await expect(goblin).toBeHidden();
  await page.keyboard.press("Control+Shift+z");
  await expect(goblin).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(goblin).toBeHidden();
});

test("the Notebook has Undo as well", async ({ page }) => {
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("tab", { name: "Notebook" }).click();
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeDisabled();
  const story = page.getByRole("textbox", { name: "Backstory" });
  await story.pressSequentially("Raised by owls.", { delay: 20 });
  await story.blur();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(story).toHaveValue("");
});
