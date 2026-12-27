import { expect, test, type Page } from "@playwright/test";
import { characterList } from "./menus";

/** Fails the test on any error in the page: uncaught exceptions, console errors, CSP violations. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Make a character, one choice at a time." })).toBeVisible();
});

test("loads without errors, explains where data lives and recommends sync", async ({ page }) => {
  const errors = watchErrors(page);
  await page.reload();
  // Nothing to lose yet, so nothing in the way of starting.
  await expect(page.getByText("Your data stays in this browser")).toHaveCount(0);
  await page.getByRole("button", { name: "New character" }).click();
  await expect(page.getByText("Your data stays in this browser")).toBeVisible();
  await page.getByRole("button", { name: "Set up sync" }).click();
  await expect(page.getByRole("heading", { name: "Sync between devices" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Your data stays in this browser")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("creates a character and opens its views", async ({ page }) => {
  const errors = watchErrors(page);
  await page.getByRole("button", { name: "New character" }).last().click();
  await expect(page.getByRole("tab", { name: /Build/ })).toBeVisible();
  await page.getByRole("tab", { name: /Sheet/ }).click();
  await expect(page.getByRole("tab", { name: /Sheet/ })).toHaveAttribute("aria-selected", "true");
  // It is saved: still there after a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Make a character, one choice at a time." })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("finds a spell in the compendium and reads it", async ({ page }) => {
  await nav(page, "Compendium").click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Fireball");
  // The exact match comes first, before "Delayed Blast Fireball".
  await page.getByRole("list", { name: "Results" }).getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: "Fireball", exact: true })).toBeVisible();
  await expect(page.getByText(/8d6/).first()).toBeVisible();
});

test("runs a fight: adds monsters from the compendium and a timed condition", async ({ page }) => {
  const errors = watchErrors(page);
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Test campaign");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: /^Combat$/ }).click();

  await page.getByLabel("How many creatures").fill("2");
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page.getByRole("button", { name: "Add 2 to the fight" }).first().click();
  await expect(page.getByRole("listitem").filter({ hasText: "Goblin Warrior 1" }).first()).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Goblin Warrior 2" }).first()).toBeVisible();

  await page.getByRole("checkbox", { name: "Select Goblin Warrior 1" }).check();
  await page.getByRole("group", { name: "Selected fighters" }).getByRole("button", { name: "Condition", exact: true }).click();
  await page.getByLabel("for rounds").fill("1");
  await page.getByRole("button", { name: "Prone", exact: true }).click();
  await expect(page.getByText(/Prone, until round/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("saves a backup file with everything in it", async ({ page }) => {
  await page.getByRole("button", { name: "New character" }).last().click();
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save file" }).click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray();
  const backup = JSON.parse(Buffer.concat(text).toString("utf8"));
  expect(backup.format).toBe("weaver-backup");
  expect(backup.characters).toHaveLength(1);
  expect(JSON.stringify(backup)).not.toMatch(/apiKey/i);
});

test("levels up, removes the level, and undoes the removal", async ({ page }) => {
  const errors = watchErrors(page);
  await page.getByRole("button", { name: "New character" }).last().click();
  // Quick build: a ready level 1 fighter.
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Fighter/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page
    .getByRole("button", { name: /^Class/ })
    .first()
    .click();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();

  // The next level is in the character's own class unless another is picked.
  await expect(page.getByRole("combobox").filter({ hasText: "Fighter (current)" })).toBeVisible();
  await page.getByRole("button", { name: "Level up to 2" }).click();
  await expect(page.getByRole("main").getByText("Fighter 2").first()).toBeVisible();
  await page.getByRole("button", { name: "Remove level 2" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove level 2" }).click();
  await expect(page.getByRole("button", { name: "Level up to 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove level/ })).toHaveCount(0);

  await undo.click();
  await expect(page.getByRole("button", { name: "Level up to 3" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("undo stays clear of the dice tray when it opens", async ({ page }) => {
  await page.getByRole("button", { name: "New character" }).last().click();
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Fighter/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page.getByRole("tab", { name: /Play/ }).click();
  await page.getByRole("button", { name: "Open the dice tray" }).click();
  const tray = await page.getByRole("region", { name: "Dice tray" }).boundingBox();
  const undo = await page.getByRole("button", { name: "Undo" }).boundingBox();
  expect(tray && undo).toBeTruthy();
  // On the character's panel, not hidden behind the tray.
  expect(undo!.x + undo!.width).toBeLessThanOrEqual(tray!.x + 1);
});

test("undo survives a reload", async ({ page }) => {
  await page.getByRole("button", { name: "New character" }).last().click();
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Fighter/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
});

for (const [name, subclassLevel] of [
  ["Bard", 3],
  ["Barbarian", 3],
] as const)
  test(`a ${name} levels up to ${subclassLevel} in their own class and is offered a subclass`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();
    const step = page.getByRole("navigation", { name: "Build steps" }).getByRole("button", { name: /^Class/ });
    for (let level = 2; level <= subclassLevel; level++) {
      await step.click();
      await page.getByRole("button", { name: `Level up to ${level}` }).click();
      await expect(page.getByRole("main").getByText(`${name} ${level}`).first()).toBeVisible();
    }
    await step.click();
    await expect(page.getByRole("heading", { name: `${name} subclass` })).toBeVisible();
    expect(errors).toEqual([]);
  });

test("a quick build with the 2014 rules is ready to play", async ({ page }) => {
  const errors = watchErrors(page);
  const rail = await characterList(page);
  await rail.getByRole("combobox").first().click();
  await page.getByRole("option", { name: /2014/ }).click();
  await rail.getByRole("button", { name: "New character" }).click();
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  // Clerics also take their subclass at level 1 in these rules.
  await page.getByRole("option", { name: /^Cleric/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page.getByRole("tab", { name: /^Play/ }).click();
  await expect(page.getByRole("button", { name: "Take damage" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the notices that travel with the app can be read in it", async ({ page }) => {
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "About and legal" }).click();
  await page.getByRole("link", { name: "Third-party notices" }).click();
  const notices = page.getByRole("dialog").getByRole("region", { name: "Third-party notices" });
  // The rules, a font (its license must ship with it) and a library.
  for (const text of ["System Reference Document 5.2.1", "SIL OPEN FONT LICENSE", "## react - "]) await expect(notices).toContainText(text);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
