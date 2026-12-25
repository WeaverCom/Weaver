// Playing: casting and rolling a spell, dice in rules text, what conditions do to rolls, a short rest, gear in
// Play. And the GM's side of a fight: several foes at once, and what's asked of the players.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/table-${name}.png` });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const PHONE = { width: 360, height: 740 };
const PC = { width: 1280, height: 800 };

/** The sample campaign and its wizard, at level 5 with a fireball, on the same device. */
async function start(page: Page, campaign: Record<string, unknown> = {}) {
  const backup = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8"));
  const [c] = backup.campaigns;
  const [aria] = backup.characters;
  aria.campaignId = c.id;
  aria.asked = [];
  // Every choice of a fifth-level wizard, so Play is open.
  aria.classes = [{ classRef: "srd-5-2:wizard", level: 5, subclassRef: "srd-5-2:evoker" }];
  aria.feats.push({ ref: "srd-5-2:ability-score-improvement", slot: "srd-5-2:wizard@4", increases: { int: 2 } });
  aria.spells.push({ ref: "srd-5-2:fire-bolt", source: "srd-5-2:wizard", kind: "cantrip" });
  for (const id of ["fireball", "color-spray", "detect-magic", "fly", "shatter"]) aria.spells.push({ ref: `srd-5-2:${id}`, source: "srd-5-2:wizard", kind: "prepared" });
  for (const k of ["tables", "shops", "worldCalendar", "rolls", "zero", "tactics", "living", "asks", "combat", "encounters"]) delete c[k];
  backup.campaigns = [{ ...c, role: "dm", party: [aria], ...campaign }];
  backup.characters = [aria];
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);
}
async function play(page: Page) {
  await page
    .getByRole("button", { name: /^Aria Vell/ })
    .first()
    .click();
  await page.getByRole("tab", { name: "Play" }).click();
}
async function fight(page: Page) {
  await nav(page, "Campaigns").click();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Fixture campaign/ })
    .first()
    .click();
  await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Combat", exact: true }).click();
}
const foe = (id: string, name: string, initiative: number, more = {}) => ({
  id,
  name,
  initiative,
  creatureRef: "srd-5-2:creature-wolf",
  hp: 11,
  hpMax: 11,
  ac: 12,
  conditions: [],
  conditionEnds: {},
  notes: "",
  ...more,
});

test("a spell rolls at the level it's cast, and spends that slot", async ({ page }) => {
  await start(page);
  await play(page);
  await page.getByRole("tab", { name: /^Spells/ }).click();
  const burning = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Burning Hands", exact: true }) });
  await expect(burning.getByRole("button", { name: "Damage 3d6 fire" })).toBeVisible();
  await burning.getByRole("radio", { name: "Level 3 slot" }).click();
  await burning.getByRole("button", { name: "Damage 5d6 fire" }).click();
  await expect(page.getByRole("region", { name: "Dice tray" }).getByText("Burning Hands: damage")).toBeVisible();
  await shot(page, "spells");
  await page.getByRole("button", { name: "Close the dice tray" }).first().click();
  await burning.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(page.getByRole("group", { name: "level 3 slot: 1 of 2 left" })).toBeVisible();
  await page.setViewportSize(PHONE);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await burning.scrollIntoViewIfNeeded();
  await shot(page, "spells-phone");
});

test("any dice can be typed, dice in rules text roll where they're read, and a condition offers what it does", async ({ page }) => {
  await start(page);
  await play(page);
  await page.getByRole("button", { name: "Open the dice tray" }).click();
  const tray = page.getByRole("region", { name: "Dice tray" });
  await tray.getByLabel("Dice to roll").fill("2d1+3");
  await tray.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(tray.getByText(/^1 \+ 1 \+ 3 = 5/)).toBeVisible();
  await page.getByRole("button", { name: "Close the dice tray" }).first().click();

  await page.getByRole("tab", { name: /^Spells/ }).click();
  await page.getByRole("button", { name: "Fireball", exact: true }).click();
  const text = page.getByRole("dialog");
  await text.getByRole("button", { name: "Roll 8d6" }).click();
  await expect(text.locator("output")).toHaveText(/^\d+$/);
  await shot(page, "dice-in-text");
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "Rest & conditions" }).click();
  await page.getByRole("combobox", { name: "Add condition" }).click();
  await page.getByRole("option", { name: "Poisoned" }).click();
  await page.getByRole("tab", { name: "Actions", exact: true }).click();
  await page
    .getByRole("button", { name: /^Attack \+/ })
    .first()
    .click();
  await tray.getByRole("button", { name: "Poisoned: Disadvantage" }).click();
  await expect(tray.getByText(/^Disadvantage: rolled/)).toBeVisible();
  await expect(tray.getByRole("button", { name: "Poisoned: Disadvantage" })).toHaveCount(0);
  await shot(page, "condition-hint");
});

test("half damage, a short rest in one place, and gear without leaving Play", async ({ page }) => {
  await start(page);
  await play(page);
  await page.getByLabel("Amount").fill("9");
  await page.getByRole("button", { name: "Half", exact: true }).click();
  await expect(page.getByLabel("Amount")).toHaveValue("4");
  await page.getByRole("button", { name: "Take damage" }).click();
  await page.getByRole("tab", { name: "Rest & conditions" }).click();
  await page.getByRole("button", { name: "Take a short rest" }).click();
  const rest = page.getByRole("dialog", { name: "Short rest" });
  await rest.getByLabel("Your d6 for the hit die").fill("1");
  await rest.getByRole("button", { name: "Use", exact: true }).click();
  await expect(rest.getByText("4 of 5 left")).toBeVisible();
  await shot(page, "short-rest");
  await rest.getByRole("button", { name: "Finish the rest" }).click();
  await expect(rest).toBeHidden();

  await page.getByRole("tab", { name: "Equipment" }).click();
  await page.getByRole("button", { name: "Put Spear away" }).click();
  await expect(page.getByRole("button", { name: "Equip Spear" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Equip Robe" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add an item" }).click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Shield");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Equip Shield" })).toBeVisible();
  await shot(page, "equipment");
  await page.setViewportSize(PHONE);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "equipment-phone");
});

test("a fight: several foes at once, a save that halves, a hidden foe, and what it was worth", async ({ page }) => {
  await start(page, {
    rules: { allowedPacks: [], packNames: {}, advancement: "xp" },
    combat: {
      active: true,
      round: 1,
      turn: 0,
      combatants: [
        foe("w1", "Wolf 1", 18),
        foe("w2", "Wolf 2", 18),
        foe("d", "Old Smoke", 12, { creatureRef: "srd-5-2:creature-adult-red-dragon", hp: 256, hpMax: 256, ac: 19 }),
        { id: "pc", name: "Aria Vell", initiative: 9, characterId: "00000000-0000-4000-8000-000000000001", conditions: [], conditionEnds: {}, notes: "" },
      ],
    },
  });
  await fight(page);
  const row = (name: string) => page.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: `Select ${name}` }) });
  const bar = page.getByRole("group", { name: "Selected fighters" });
  await shot(page, "fight");
  await page.getByRole("checkbox", { name: "Select Wolf 1" }).check();
  await page.getByRole("checkbox", { name: "Select Wolf 2" }).check();
  await bar.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByLabel("DC", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(row("Wolf 1").getByRole("button", { name: /failed$/ })).toBeVisible();
  // Tapping the result turns it round: this one saved after all.
  await row("Wolf 2")
    .getByRole("button", { name: /failed$/ })
    .click();
  await bar.getByLabel("Amount").fill("8");
  await shot(page, "fight-selected");
  await bar.getByRole("button", { name: "Damage", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hit points of Wolf 1: 3 of 11" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hit points of Wolf 2: 7 of 11" })).toBeVisible();
  await expect(bar).toHaveCount(0);

  await page.getByRole("button", { name: "Hit points of Wolf 1: 3 of 11" }).click();
  await expect(bar.getByLabel("Amount")).toBeFocused();
  await bar.getByLabel("Amount").fill("20");
  await page.keyboard.press("Enter");
  await page.getByRole("checkbox", { name: "Select Wolf 2" }).check();
  await bar.getByRole("button", { name: "Condition" }).click();
  await page.getByLabel("for rounds").fill("2");
  await page.getByRole("button", { name: "Prone", exact: true }).click();
  await expect(row("Wolf 2").getByText("Prone, until round 3")).toBeVisible();
  await page.getByRole("checkbox", { name: "Select Wolf 2" }).check();
  await bar.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Hide from the players" }).click();
  await expect(row("Wolf 2").getByRole("img", { name: "Hidden from the players" })).toBeVisible();

  // The dragon's turn: its limited uses are at hand, and its sheet rolls.
  await page.getByRole("button", { name: "Next turn" }).click();
  await page.getByRole("button", { name: "Next turn" }).click();
  await row("Old Smoke").getByRole("button", { name: "Use Legendary actions" }).first().click();
  await expect(row("Old Smoke").getByRole("group", { name: /^Legendary actions: 2 of 3 left/ })).toBeVisible();
  await shot(page, "fight-dragon");
  await row("Old Smoke").getByRole("button", { name: "Old Smoke", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Old Smoke" });
  await sheet.getByRole("button", { name: "Roll +14" }).first().click();
  await expect(sheet.locator("output").first()).toHaveText(/^\d+\/ \d+/);
  await shot(page, "fight-sheet");
  await page.keyboard.press("Escape");

  await page.setViewportSize(PHONE);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole("checkbox", { name: "Select Old Smoke" }).check();
  await shot(page, "fight-phone");
  await page.getByRole("checkbox", { name: "Select Old Smoke" }).uncheck();
  await page.setViewportSize(PC);

  await page.getByRole("button", { name: "End the fight" }).click();
  const end = page.getByRole("dialog", { name: "End the fight?" });
  await expect(end.getByText("1 of 3 foes down")).toBeVisible();
  await expect(end.getByLabel("XP each")).toHaveValue("50");
  await shot(page, "fight-end");
  await end.getByRole("button", { name: "End the fight" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await play(page);
  await expect(page.getByRole("list", { name: "From your GM" }).getByText("50 XP")).toBeVisible();
});

test("what the GM asks is answered with a tap in Play", async ({ page }) => {
  await start(page, {
    combat: {
      active: true,
      round: 1,
      turn: 0,
      combatants: [foe("w1", "Wolf", 18), { id: "pc", name: "Aria Vell", initiative: 9, characterId: "00000000-0000-4000-8000-000000000001", conditions: [], conditionEnds: {}, notes: "" }],
    },
  });
  await fight(page);
  const bar = page.getByRole("group", { name: "Selected fighters" });
  await page.getByRole("button", { name: /^Hit points of Aria Vell/ }).click();
  await bar.getByLabel("Amount").fill("7");
  await bar.getByRole("button", { name: "Damage", exact: true }).click();
  await expect(page.getByRole("img", { name: "waiting for the player" })).toBeVisible();
  await page.getByRole("button", { name: "Ask the party" }).click();
  const ask = page.getByRole("dialog", { name: "Ask the party" });
  await ask.getByRole("combobox", { name: "What" }).click();
  await page.getByRole("option", { name: "Dexterity saving throw" }).click();
  await ask.getByLabel("DC").fill("10");
  await shot(page, "ask");
  await ask.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("list", { name: "What they rolled" }).getByRole("img", { name: "waiting" })).toBeVisible();

  await play(page);
  const cards = page.getByRole("list", { name: "From your GM" });
  await expect(cards.getByText("7 damage")).toBeVisible();
  await shot(page, "asked");
  await page.setViewportSize(PHONE);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "asked-phone");
  await page.setViewportSize(PC);
  await cards.getByRole("button", { name: "Half (3)" }).click();
  await expect(cards.getByText("7 damage")).toHaveCount(0);
  await cards.getByLabel("Your d20").fill("20");
  await cards.getByRole("button", { name: "Use", exact: true }).click();
  await expect(cards).toHaveCount(0);

  await fight(page);
  await expect(page.getByRole("list", { name: "What they rolled" }).getByText(/^2\d, Success$/)).toBeVisible();
  await expect(page.getByRole("img", { name: "waiting for the player" })).toHaveCount(0);
});

test("the quick search opens a place in the campaign's world, and the Compendium narrows by level and challenge", async ({ page }) => {
  await start(page);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Search rules, spells, items, characters…").fill("bellm");
  await shot(page, "search");
  await page.getByRole("option", { name: /^Bellmouth/ }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Bellmouth");

  await nav(page, "Compendium").click();
  await page.getByRole("combobox", { name: "Kind" }).click();
  await page.getByRole("option", { name: "Creatures" }).click();
  await page.getByRole("combobox", { name: "Challenge rating" }).click();
  await page.getByRole("option", { name: "Challenge 1/4", exact: true }).click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Wolf");
  const results = page.getByRole("list", { name: "Results" });
  await expect(results.getByRole("button", { name: /^Wolf/ })).toHaveCount(1);
  await expect(results.getByRole("button", { name: /^Dire Wolf/ })).toHaveCount(0);
  await results.getByRole("button", { name: /^Wolf/ }).click();
  await page.getByRole("button", { name: "Roll 1d6 + 2" }).first().click();
  await expect(page.locator("output").first()).toHaveText(/^\d+$/);
  await shot(page, "compendium");
});

test("a player sells to a shop for its share of the price", async ({ page }) => {
  await start(page, {
    role: "player",
    shops: [{ id: "s", name: "The Copper Heron", description: "", open: true, items: [], buys: 50 }],
  });
  await nav(page, "Campaigns").click();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Fixture campaign/ })
    .first()
    .click();
  await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Shops", exact: true }).click();
  await page.getByRole("combobox", { name: "Sell something to The Copper Heron" }).click();
  await shot(page, "sell");
  await page.getByRole("option", { name: /^Shortbow/ }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Aria Vell gets 12");
  await page.getByRole("alertdialog").getByRole("button", { name: "Sell" }).click();
  await page.getByRole("combobox", { name: "Sell something to The Copper Heron" }).click();
  await expect(page.getByRole("option", { name: /^Shortbow/ })).toHaveCount(0);
});
