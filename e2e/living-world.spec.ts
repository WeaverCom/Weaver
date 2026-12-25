// The world while the players are away (schemes, weather, what changed), and the tactic cards of foes.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/living-${name}.png` });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/** The GM's sample campaign, open on one of its sections, with these changes. */
async function start(page: Page, section: string, campaign: Record<string, unknown>) {
  const backup = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8"));
  const [c] = backup.campaigns;
  for (const k of ["tables", "shops", "worldCalendar", "rolls", "zero", "tactics", "living"]) delete c[k];
  backup.campaigns = [{ ...c, role: "dm", ...campaign }];
  backup.characters = [];
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);
  await nav(page, "Campaigns").click();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Fixture campaign/ })
    .first()
    .click();
  await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: section, exact: true }).click();
}

test("days pass: a scheme moves on, the weather changes, and the GM reads what happened", async ({ page }) => {
  await start(page, "Calendar", {});
  await page.getByRole("tab", { name: "While they're away" }).click();
  await page.getByRole("button", { name: "12 months of 30 days" }).click();
  await page.getByRole("button", { name: "New scheme" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("The drowned bell");
  await dialog.getByRole("textbox", { name: /^Steps, one a line/ }).fill("The cult finds the bell\nThe bell rings at midnight\nThe sea answers");
  await dialog.getByRole("combobox", { name: "How often it works" }).click();
  await page.getByRole("option", { name: /^Always/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.getByRole("combobox", { name: "Where the weather comes from" }).click();
  await page.getByRole("option", { name: "New weather table" }).click();
  await expect(page.getByText(/^Today: ./)).toBeVisible();

  await page.getByLabel("Days to pass").fill("16");
  await page.getByRole("button", { name: "Pass these days" }).click();
  const news = page.getByRole("region", { name: "What changed" });
  await expect(news.getByText("The cult finds the bell")).toBeVisible();
  await expect(news.getByText("The bell rings at midnight")).toBeVisible();
  await expect(news.getByText("16 days, since 1 Month I, 1")).toBeVisible();
  await expect(page.getByRole("img", { name: "2 of 3 steps done" })).toBeVisible();
  await shot(page, "world");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "world-phone");
  await page.setViewportSize({ width: 1280, height: 800 });

  // What happened is in the calendar, for the GM only until they share it.
  await page.getByRole("tab", { name: "In the world" }).click();
  await page
    .getByRole("button", { name: /The bell rings at midnight$/ })
    .last()
    .click();
  await expect(page.getByRole("article").getByText("only you")).toBeVisible();
  await page.getByRole("tab", { name: "While they're away" }).click();
  await page.getByRole("button", { name: "I've read it" }).click();
  await expect(news).toHaveCount(0);
});

test("a foe's tactic card follows the fight, and the GM can change it", async ({ page }) => {
  const wolf = { id: "wolf", name: "Wolf", creatureRef: "srd-5-2:creature-wolf", initiative: 20, hp: 11, hpMax: 11, ac: 12 };
  await start(page, "Combat", { combat: { active: true, round: 1, turn: 0, combatants: [wolf, { id: "thug", name: "Thug", initiative: 1 }] } });
  const line = page.getByRole("button", { name: "Tactics of Wolf" });
  await expect(line).toContainText("Round 1: Stalk them unseen");
  await page.getByRole("checkbox", { name: "Select Wolf" }).check();
  await page.getByLabel("Amount").fill("8");
  await page.getByRole("button", { name: "Damage", exact: true }).click();
  await expect(line).toContainText("Below 50% HP: Run for its lair.");
  await shot(page, "fight");
  await line.click();
  const dialog = page.getByRole("dialog");
  const card = dialog.getByRole("list", { name: "Tactics of Wolf" });
  await expect(card.locator('[aria-current="step"]')).toContainText("Run for its lair.");
  await shot(page, "card");
  const before = await card.innerText();
  await dialog.getByRole("button", { name: "Another idea" }).click();
  await expect(card).not.toHaveText(before);
  await dialog.getByRole("button", { name: "Edit" }).click();
  await dialog.getByRole("textbox", { name: "When it's hurt" }).fill("Howls, and three more wolves come.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("three more wolves");
  await page.setViewportSize({ width: 360, height: 740 });
  await shot(page, "card-phone");
  await page.keyboard.press("Escape");
  await expect(line).toContainText("three more wolves");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "fight-phone");
});
