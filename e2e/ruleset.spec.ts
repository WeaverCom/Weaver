import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { newCharacter } from "./menus";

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
    await page.getByRole("button", { name: /^Something to work towards/ }).click();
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
    for (const name of ["Stats", "Tracks", "Rolls", "Goals", "Skills", "Levels", "Fields", "Sheet", "GM's table"]) {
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

test("with many rulesets, the page to choose one is compact and can be searched", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Packs" }).click();
  const example = JSON.parse(readFileSync("examples/packs/tiny-heroes/pack.json", "utf8"));
  const pack = (n: number) => {
    const id = `game-${n}`;
    const text = JSON.stringify(example).replaceAll("tiny-heroes", id);
    const made = JSON.parse(text);
    Object.assign(made.manifest, { name: `Game ${n}`, description: n === 7 ? "Órbita: lost in space." : "One of many." });
    return { name: `${id}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(made)) };
  };
  await page.locator("input[type=file][multiple]").setInputFiles(Array.from({ length: 20 }, (_, n) => pack(n)));
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Import \d+ packs$/ })
    .click();

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Characters", exact: true }).click();
  await page.getByRole("button", { name: "New character" }).click();
  const rules = page.getByRole("list", { name: "Choose the rules" }).getByRole("button");
  await expect(rules).toHaveCount(23);
  const search = page.getByRole("searchbox", { name: "Search the rules" });
  await expect(search).toBeFocused();
  // Many fit in the window at once, and the page itself doesn't scroll.
  expect((await rules.nth(11).boundingBox())!.y).toBeLessThan(800);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  await page.setViewportSize(phone);
  expect(await fits(page)).toBe(true);
  await search.fill("nothing like it");
  await expect(page.getByText("Nothing matches “nothing like it”.")).toBeVisible();
  await search.fill("space orbita");
  await expect(rules).toHaveCount(1);
  await rules.click();
  await page.getByRole("button", { name: "All characters" }).click();

  // The ones in use come first.
  await page.getByRole("button", { name: "New character" }).click();
  await expect(rules.first()).toContainText("Game 7");
});

test("a character of another game system has Undo too, and typing is taken back in one go", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Packs" }).click();
  await page.locator("input[type=file][multiple]").setInputFiles("examples/packs/tiny-heroes/pack.json");
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Import( pack| this pack| \d+ packs?)?$/ })
    .click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Characters", exact: true }).click();
  await newCharacter(page, { rules: /Tiny/ });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const name = page.getByRole("textbox", { name: "Character name" });
  await expect(undo).toBeDisabled();
  await name.selectText();
  await name.pressSequentially("Pip the Bold", { delay: 20 });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(name).toHaveValue("New hero");
  await expect(undo).toBeDisabled();
});
