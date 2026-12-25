// The GM's tools around a session: preparing it, rumours, secrets, standing, the road, downtime, and fights that change.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const section = (page: Page, name: string) => page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name, exact: true }).click();
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();

/** A picture at both sizes; nothing may widen the phone's page. */
async function shots(page: Page, name: string) {
  await page.screenshot({ path: `e2e-screenshots/tools-${name}.png`, fullPage: true });
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `e2e-screenshots/tools-${name}-phone.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
}

const entry = (id: string, name: string, more = {}) => ({ id, typeId: "kind", name, fields: [], pins: [], links: [], tags: [], dmNote: "", reveal: { mode: "hidden" }, ...more });
const quest = { id: "q", kind: "quest", title: "Silence the bell", body: "Before the full moon.", to: [], status: "open", hidden: false, updatedAt: "2026-12-01T00:00:00.000Z" };
const day = { year: 1, month: 1, day: 1 };
const scheme = {
  id: "bell",
  name: "The drowned bell",
  entryId: "cult",
  steps: ["The cult finds the bell", "The bell rings at midnight"],
  done: 0,
  every: 7,
  chance: 100,
  paused: false,
  swayed: true,
  last: day,
};
const calendar = { months: Array.from({ length: 12 }, (_, i) => ({ name: `Month ${i + 1}`, days: 30 })), weekdays: [], moons: [], era: "", today: day, events: [] };

/** The sample campaign with these changes, open. `role: "player"`: the sample character plays in it. */
async function start(page: Page, changes: Record<string, unknown>) {
  const backup = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8"));
  const [c] = backup.campaigns;
  for (const k of [
    "tables",
    "shops",
    "worldCalendar",
    "rolls",
    "zero",
    "tactics",
    "living",
    "prep",
    "rumours",
    "standings",
    "secrets",
    "journey",
    "downtime",
    "encounters",
    "sessions",
    "combat",
    "handouts",
  ])
    delete c[k];
  const [hero] = backup.characters;
  const lore = { types: [{ id: "kind", name: "People", icon: "user" }], flags: [], entries: [entry("cult", "The Tide Cult"), entry("mara", "Old Mara", { dmNote: "She lies about the mill." })] };
  backup.campaigns = [{ ...c, role: "dm", lore, party: [{ ...hero, downtime: [] }], ...changes }];
  backup.characters = changes.role === "player" ? [{ ...hero, campaignId: c.id, downtime: [] }] : [];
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
  return hero.name as string;
}

test("preparing a session: who may turn up, a list, secrets in danger, and last time on the display", async ({ page }) => {
  await start(page, {
    handouts: [quest],
    sessions: [{ id: "s1", date: "2026-12-20", title: "The mill", notes: "They met Old Mara at the mill. She lied.\nThe bell rang under the water." }],
    encounters: [{ id: "f", name: "The bridge", notes: "", party: true, events: [], members: [{ id: "w", name: "Wolf", creatureRef: "srd-5-2:creature-wolf", count: 2, notes: "", hpMax: 11 }] }],
  });
  await section(page, "Sessions");
  await page.getByRole("group", { name: "Likely" }).getByRole("button", { name: "Old Mara" }).click();
  const faces = page.getByRole("region", { name: "Who may turn up" });
  await faces.getByText("Old Mara").click();
  await expect(faces.getByText("She lies about the mill.")).toBeVisible();
  await page.getByLabel("Something to prepare").fill("Draw the crypt");
  await page.keyboard.press("Enter");
  await page.getByRole("checkbox", { name: "Draw the crypt" }).check();
  await page.getByRole("button", { name: "Draft it from the notes" }).click();
  await expect(page.getByRole("textbox", { name: "Last time on…" })).toHaveValue(/They met Old Mara at the mill\.\nThe bell rang under the water\.[\s\S]*Still to do: Silence the bell/);

  await tab(page, "Secrets & clues");
  await page.getByLabel("New secret").fill("Who sank the bell?");
  await page.keyboard.press("Enter");
  for (const x of ["Wet footprints", "A torn sail"]) {
    await page.getByLabel("New clue").fill(x);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByText("One clue left")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Is it found?" }).first().click();
  await page.getByRole("option", { name: "Lost" }).click();
  await expect(page.getByText("One clue left")).toBeVisible();
  await shots(page, "secrets");
  await tab(page, "Prepare");
  const danger = page.getByRole("region", { name: "Secrets that may get stuck" });
  await expect(danger).toContainText("Who sank the bell?");
  await shots(page, "prepare");

  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Show it on the display" }).click();
  const display = await popup;
  await expect(display.getByRole("heading", { name: /^Last time on/ })).toBeVisible();
  await expect(display.getByText("The bell rang under the water.")).toBeVisible();
  await display.setViewportSize({ width: 1280, height: 720 });
  await display.screenshot({ path: "e2e-screenshots/tools-recap.png" });
  await display.close();
  // The link opens the page it names, also a second time.
  for (let i = 0; i < 2; i++) {
    await danger.getByRole("button", { name: "Open" }).click();
    await expect(page.getByLabel("New secret")).toBeVisible();
    await tab(page, "Prepare");
  }
});

test("schemes start rumours, and what a faction thinks sways its schemes and prices", async ({ page }) => {
  await start(page, {
    worldCalendar: calendar,
    living: { schemes: [scheme], setbacks: [], weather: [] },
    shops: [{ id: "shop", name: "The Tide Shop", description: "", open: true, items: [{ id: "rope", name: "Rope", priceCp: 100, notes: "" }] }],
  });
  await section(page, "Calendar");
  await tab(page, "While they're away");
  const standing = page.getByRole("region", { name: "What they think of the party" });
  await standing.getByRole("combobox").fill("Tide");
  await page.keyboard.press("Enter");
  await standing.getByLabel("What the party did").fill("Burned their boats");
  await standing.getByRole("button", { name: "The Tide Cult likes it less" }).click();
  await standing.getByRole("button", { name: "The Tide Cult likes it less" }).click();
  await expect(standing.getByText("Wary")).toBeVisible();
  await page.getByLabel("Days to pass").fill("8");
  await page.getByRole("button", { name: "Pass these days" }).click();
  await expect(page.getByRole("region", { name: "What changed" })).toContainText("The cult finds the bell");
  await shots(page, "standing");

  await section(page, "Loot & shops");
  await tab(page, "Shops");
  await page.getByRole("combobox", { name: "Whose shop it is" }).click();
  await page.getByRole("option", { name: "The Tide Cult" }).click();
  await expect(page.getByText("The party pays 110% of these prices.")).toBeVisible();

  await section(page, "Handouts & quests");
  await tab(page, "Rumours");
  const waiting = page.getByRole("list", { name: "Not told yet" });
  await expect(waiting.getByRole("listitem")).toHaveCount(3);
  await shots(page, "rumours");
  const first = await waiting.getByRole("textbox").first().inputValue();
  await waiting.getByRole("button", { name: "Tell the players" }).first().click();
  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  await tab(page, "Handouts");
  await page.getByRole("button", { name: /^Rumours/ }).click();
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveValue(`- ${first}`);
});

test("the road: days worked out on the map, then weather, meetings and arrival", async ({ page }) => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const pin = (id: string, x: number, entryId: string) => ({ id, x, y: 50, label: "", entryId, reveal: { mode: "inherit" } });
  const map = entry("map", "The coast", { image: png, pins: [pin("a", 10, "mill"), pin("b", 60, "port")], map: { width: 144, unit: "miles", perDay: 24 } });
  await start(page, {
    worldCalendar: calendar,
    tables: [{ id: "road", name: "Coast road", category: "encounter", rows: [{ weight: 1, text: "", ref: "srd-5-2:creature-wolf", quantity: "3" }] }],
    lore: { types: [{ id: "kind", name: "Places", icon: "castle" }], flags: [], entries: [map, entry("mill", "Old mill"), entry("port", "Seaport")] },
  });
  await section(page, "Calendar");
  await tab(page, "On the road");
  await page.getByRole("combobox", { name: "From" }).click();
  await page.getByRole("option", { name: "Old mill" }).click();
  await page.getByRole("combobox", { name: "To", exact: true }).click();
  await page.getByRole("option", { name: "Seaport" }).click();
  await expect(page.getByText("72 miles")).toBeVisible();
  await expect(page.getByLabel("Days on the road")).toHaveAttribute("placeholder", "3");
  await page.getByRole("combobox", { name: "What they may meet" }).click();
  await page.getByRole("option", { name: "Coast road" }).click();
  await page.getByLabel("Chance each day (%)").fill("100");
  await shots(page, "plan");
  await page.getByRole("button", { name: "Set out" }).click();
  await page.getByRole("button", { name: "Until something happens" }).click();
  await expect(page.getByText("Day 1 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Travel a day" }).click();
  await page.getByRole("button", { name: "Travel a day" }).click();
  await expect(page.getByText("They arrived.")).toBeVisible();
  await expect(page.getByText(/4 Month 1/).first()).toBeVisible();
  await shots(page, "road");
  await page.getByRole("button", { name: "Make it a fight" }).first().click();
  await expect(page.getByRole("button", { name: /^On the road, day 3/ })).toBeVisible();
});

test("downtime: the GM gives days and writes how they went", async ({ page }) => {
  const name = await start(page, { worldCalendar: calendar });
  await section(page, "Calendar");
  await tab(page, "Downtime");
  await page.getByLabel("Free days").fill("3");
  await page.getByRole("button", { name: "Give them these days" }).click();
  const row = page.getByRole("listitem", { name });
  await row.getByLabel("How it goes").fill("Sold a painting.");
  await row.getByLabel("Gold earned").fill("15");
  await shots(page, "downtime");
  await page.getByLabel("Days to pass").fill("3");
  await page.getByRole("button", { name: "Pass these days" }).click();
  await expect(page.getByText("over, and the players have the results")).toBeVisible();
  await expect(row).toContainText("Sold a painting. (15 gp)");
});

test("downtime: a player says what their character does", async ({ page }) => {
  const name = await start(page, {
    role: "player",
    party: [],
    worldCalendar: calendar,
    downtime: { id: "free", days: 5, start: day, activities: ["Craft something", "Rest"], done: false, results: [] },
  });
  const form = page.getByRole("form", { name });
  await form.getByRole("button", { name: "Craft something" }).click();
  await form.getByLabel("Details").fill("A bow");
  await form.getByRole("button", { name: "Tell your GM" }).click();
  await expect(form.getByRole("button", { name: "Tell your GM" })).toBeDisabled();
  await shots(page, "free-days");
  await section(page, "Calendar");
  await section(page, "Overview");
  await expect(form.getByLabel("Details")).toHaveValue("A bow");
  await expect(form.getByRole("button", { name: "Craft something" })).toHaveAttribute("aria-pressed", "true");
});

test("a fight that changes: an event is announced and reinforcements join at their round", async ({ page }) => {
  await start(page, {
    encounters: [
      {
        id: "f",
        name: "The bridge",
        notes: "",
        party: false,
        events: [],
        members: [
          { id: "w", name: "Wolf", count: 1, notes: "", hpMax: 11 },
          { id: "o", name: "Ogre", count: 1, notes: "", hpMax: 68 },
        ],
      },
    ],
  });
  await section(page, "Combat");
  await page.getByRole("button", { name: /^The bridge/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("As the fight goes on").click();
  await dialog.getByLabel("New event").fill("The bridge gives way");
  await dialog.getByRole("button", { name: "Add", exact: true }).first().click();
  await dialog.getByLabel("Ogre joins in round").fill("2");
  await page.screenshot({ path: "e2e-screenshots/tools-fight-plan.png" });
  // Another layout: the page is drawn again, and the fight opened anew.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("button", { name: /^The bridge/ }).click();
  await dialog.getByText("As the fight goes on").click();
  await dialog.getByLabel("Ogre joins in round").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "e2e-screenshots/tools-fight-plan-phone.png" });
  await dialog.getByRole("button", { name: "Load into the tracker" }).click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Start the fight" }).click();
  await expect(page.getByText("Round 2: The bridge gives way · joining: Ogre")).toBeVisible();
  await expect(page.getByLabel("Initiative of Ogre")).toHaveCount(0);
  await page.getByRole("button", { name: "Next turn" }).click();
  const news = page.getByRole("status", { name: "This round" });
  await expect(news).toContainText("The bridge gives way");
  await expect(news).toContainText("They join the fight: Ogre");
  await expect(page.getByLabel("Initiative of Ogre")).toBeVisible();
  await shots(page, "fight");
});

test("a player's place that differs from the map's reads in whole lines on a phone", async ({ page }) => {
  const lore = {
    types: [{ id: "kind", name: "Places", icon: "map" }],
    flags: [],
    entries: [entry("isle", "The Island of the Old Lighthouse"), entry("map", "The coast", { pins: [{ id: "p", x: 50, y: 50, entryId: "isle" }] })],
  };
  const sample = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8")).characters[0];
  await start(page, { lore, party: [{ ...sample, story: { ...sample.story, now: { entryId: "isle", place: "The Island of the Old Lighthouse", doing: "", note: "" } } }] });
  await section(page, "World");
  const text = page.getByText(/says they're in The Island/);
  await expect(text).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  // The buttons go below the words, instead of squeezing them into a column of letters.
  await expect.poll(async () => (await text.boundingBox())!.width).toBeGreaterThan(200);
  await page.screenshot({ path: "e2e-screenshots/tools-move-pin-phone.png" });
});

test("a random table takes items and creatures from the compendium, and a roll knows them", async ({ page }) => {
  await start(page, { tables: [{ id: "x", name: "Den", category: "other", rows: [] }] });
  await section(page, "Rolls & tables");
  await tab(page, "Random tables");
  await page.getByText("Add from the compendium").click();
  await page.getByLabel("Search the compendium").fill("wolf");
  await page
    .getByRole("list", { name: "Results" })
    .getByRole("listitem")
    .filter({ hasText: /^Wolf / })
    .getByRole("button", { name: "Add to the table" })
    .click();
  const lines = page.getByRole("textbox", { name: /^Results, one a line/ });
  await expect(lines).toHaveValue("#[Wolf]");
  await shots(page, "table");
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  // Only a creature the compendium knows can be made a fight.
  await expect(page.getByRole("button", { name: "Prepare as a fight" })).toBeVisible();
  // Typed: `#` suggests from the compendium, and dice in front say how many.
  await lines.fill("");
  await lines.pressSequentially("{2d4} #goblin w");
  await page.screenshot({ path: "e2e-screenshots/tools-table-typing.png" });
  await page.getByRole("option", { name: /^Goblin Warrior/ }).click();
  await expect(lines).toHaveValue("{2d4} #[Goblin Warrior] ");
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(page.getByRole("button", { name: "Prepare as a fight" })).toBeVisible();
  await page.getByRole("button", { name: "Goblin Warrior", exact: true }).first().click();
  await expect(page.getByRole("dialog").getByText("Armor Class").or(page.getByRole("dialog").getByText("AC")).first()).toBeVisible();
  await page.screenshot({ path: "e2e-screenshots/tools-table-link.png" });
});
