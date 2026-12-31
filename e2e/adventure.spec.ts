// An adventure from start to finish: made out of a campaign, sent as a file, started by another GM and followed scene by scene.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { campaignSection } from "./menus";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

/** A picture at both sizes; nothing may widen the phone's page. */
async function shots(page: Page, name: string) {
  await page.screenshot({ path: `e2e-screenshots/adventure-${name}.png` });
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `e2e-screenshots/adventure-${name}-phone.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function newCampaign(page: Page) {
  await nav(page, "Campaigns").click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await expect(dialog(page, "New campaign")).toBeVisible();
}

test("a campaign becomes an adventure another GM can run", async ({ page, browser }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("/");
  await newCampaign(page);
  await dialog(page, "New campaign")
    .getByRole("radio", { name: /The Drowned Bell/ })
    .check();
  await shots(page, "choose");
  await dialog(page, "New campaign").getByRole("textbox", { name: "Name" }).fill("My bell");
  await dialog(page, "New campaign").getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("textbox", { name: "Campaign name" })).toHaveValue("My bell");

  // The overview says where the story is.
  const story = page.getByRole("region", { name: "The story" });
  await expect(story).toContainText("Fog on the pier");
  await shots(page, "overview");
  await story.getByRole("button", { name: "Play this scene" }).click();
  const scenes = page.getByRole("list", { name: "Scenes" });
  await expect(scenes.getByText("tar, smoke and cold water")).toBeVisible();
  await shots(page, "scene");
  await scenes.getByRole("button", { name: "Played: on to the next" }).click();
  await expect(scenes.locator("[aria-current=step]")).toContainText("Soup at The Dry Oar");

  // A handout, given in its scene.
  await scenes.getByRole("button", { name: /What Tobin kept/ }).click();
  await scenes.getByRole("button", { name: "Give them: A page from the reeve's log" }).click();
  await expect(scenes.getByText("The players have it")).toBeVisible();
  await shots(page, "handout");

  // A new scene, written and tied to the world.
  await page.getByRole("textbox", { name: "New scene" }).fill("One more storm");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await scenes.getByRole("textbox", { name: "Read aloud" }).fill("Rain, all at once.");
  await shots(page, "edit");
  await scenes.getByRole("button", { name: "Done", exact: true }).click();
  await expect(scenes.getByText("Rain, all at once.")).toBeVisible();

  // The fight its scene comes to.
  await scenes.getByRole("button", { name: /An hour of low tide/ }).click();
  await scenes.getByRole("button", { name: "The Choir at low tide" }).click();
  await expect(page.getByText(/Loaded The Choir at low tide/)).toBeVisible();

  // Out as a file, with one of its heroes.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Make an adventure of it" }).click();
  const make = dialog(page, "Make an adventure of it");
  await make.getByRole("textbox", { name: "Name" }).fill("The Silent Bell");
  await make.getByRole("textbox", { name: "Author" }).fill("A test GM");
  // Only the world, until the GM says otherwise. These heroes came with the adventure: there's no player to ask.
  await expect(make.getByRole("checkbox")).toHaveCount(0);
  await make.getByRole("button", { name: "The world and its heroes" }).click();
  await expect(make.getByRole("button", { name: /^Ask \d/ })).toHaveCount(0);
  const heroes = make.getByRole("checkbox");
  const hero = (await make.locator("label:has(input[type=checkbox]) span.font-medium").first().textContent())!.trim();
  for (let i = 1; i < (await heroes.count()); i++) await heroes.nth(i).uncheck();
  await expect(heroes.first()).toBeChecked();
  await shots(page, "make");
  await make.getByRole("button", { name: "Save the file" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog(page, "Save this file with a password?").getByRole("button", { name: "Save file" }).click()]);
  expect(download.suggestedFilename()).toBe("the-silent-bell.weaver-adventure.json");
  const file = await download.path();
  expect(readFileSync(file, "utf8")).not.toMatch(/"(link|keys|sessions|ledger)":/);

  // Someone else, on their own computer.
  const other = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  const theirs = await other.newPage();
  await theirs.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await theirs.goto("/");
  await newCampaign(theirs);
  const start = dialog(theirs, "New campaign");
  await start.locator("input[type=file]").setInputFiles({ name: "the-silent-bell.weaver-adventure.json", mimeType: "application/json", buffer: readFileSync(file) });
  await expect(start.getByRole("radio", { name: /The Silent Bell/ })).toBeChecked();
  await expect(start.getByText("Bring its ready hero")).toBeVisible();
  await shots(theirs, "start");
  await start.getByRole("button", { name: "Start" }).click();
  await expect(theirs.getByRole("textbox", { name: "Campaign name" })).toHaveValue("The Silent Bell");
  // Nothing has been played yet, whatever happened at the first table.
  await expect(theirs.getByRole("region", { name: "The story" })).toContainText("Fog on the pier");
  await campaignSection(theirs, "Party");
  await expect(theirs.getByRole("main").getByText(hero).first()).toBeVisible();
  // It's a pack like any other, and starts from there too.
  await nav(theirs, "Packs").click();
  await theirs.getByRole("button", { name: "Start The Silent Bell" }).scrollIntoViewIfNeeded();
  await shots(theirs, "packs");
  await theirs.getByRole("button", { name: "Start The Silent Bell" }).click();
  await expect(dialog(theirs, "New campaign").getByRole("radio", { name: /The Silent Bell/ })).toBeChecked();
  await other.close();
});
