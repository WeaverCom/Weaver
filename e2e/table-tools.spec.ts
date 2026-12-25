// The tools for the table: rolls and random tables, shops, the world's calendar, session zero, what the display
// shows, how hard a fight is, the keepsake book, the pack finder and the test bench.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const STARTERS = read("../examples/packs/table-starters/pack.json");
const AT = "2026-12-01T10:00:00.000Z";
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/table-${name}.png` });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/** Weaver with a campaign in it, from a backup: the GM's with Aria in the party, or Aria's player's. */
async function start(page: Page, role: "dm" | "player", campaign: Record<string, unknown> = {}, hero: Record<string, unknown> = {}) {
  const backup = JSON.parse(read("../src/core/fixtures/formats/latest-backup.json"));
  const [c] = backup.campaigns;
  // The sample file has some of everything: these tests start without.
  for (const k of ["tables", "shops", "worldCalendar", "rolls", "zero"]) delete c[k];
  const aria = { ...backup.characters[0], limits: [], purchases: [], ...hero, ...(role === "player" ? { campaignId: c.id } : {}) };
  backup.characters = role === "player" ? [aria] : [];
  backup.campaigns = [{ ...c, role, party: role === "dm" ? [aria] : [], ...campaign }];
  backup.packs = [{ pack: JSON.parse(STARTERS), sha256: "0".repeat(64), enabled: true, source: "imported", importedAt: AT }];
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Settings").click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  // Weaver opens again with what was restored.
  await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);
}

async function openCampaign(page: Page) {
  await nav(page, "Campaigns").click();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Fixture campaign/ })
    .first()
    .click();
}
const section = (page: Page, name: string) => page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name, exact: true }).click();

test("the GM rolls in secret, and a table's result goes to the loot", async ({ page }) => {
  await start(page, "dm");
  await openCampaign(page);
  await section(page, "Rolls & tables");
  await page.getByLabel("Dice", { exact: true }).fill("2d6+3");
  await page.getByLabel("What for").fill("Ambush");
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(page.getByText("GM Ambush")).toBeVisible();
  await expect(page.getByRole("img", { name: "Only you see this roll" })).toBeVisible();
  await shot(page, "rolls");

  await page.getByRole("tab", { name: "Random tables" }).click();
  await page.getByRole("button", { name: /^Odd things/ }).click();
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  const got = await page.getByRole("list", { name: "Result" }).innerText();
  await shot(page, "random");
  await page.getByRole("button", { name: "Add to the loot" }).click();

  // The GM's own: a copy that can be changed, with the numbers nobody wrote a result for pointed out.
  await page.getByRole("button", { name: "New table" }).click();
  await page.getByLabel("Results, one a line").fill("1-3 Rain\n5-6 Sun");
  await expect(page.getByText("No result for 4.")).toBeVisible();
  await shot(page, "own");

  await section(page, "Loot & shops");
  await expect(page.getByText(got.trim())).toBeVisible();

  // On a phone, nothing sticks out sideways.
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [name, tabs] of [
    ["Loot & shops", ["Loot", "Shops"]],
    ["Rolls & tables", ["Rolls", "Random tables"]],
    ["Rules", ["Rules", "Session zero"]],
  ] as const) {
    await page.getByRole("combobox", { name: "Campaign section" }).click();
    await page.getByRole("option", { name, exact: true }).click();
    for (const tab of tabs) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      expect(await sideways(page), tab).toBeLessThanOrEqual(0);
      await shot(page, `phone-${tab.toLowerCase().replace(" ", "-")}`);
    }
  }
});

test("a shop: the GM fills it and opens it, a player buys", async ({ page, browser }) => {
  await start(page, "dm");
  await openCampaign(page);
  await section(page, "Loot & shops");
  await page.getByRole("tab", { name: "Shops" }).click();
  await page.getByRole("button", { name: "New shop" }).click();
  await page.getByRole("button", { name: "Add an item from the compendium" }).or(page.getByText("Add an item from the compendium")).first().click();
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Potion of Healing");
  await page.getByRole("button", { name: "Put on the shelf" }).first().click();
  await page.getByLabel("Price (gp)").fill("7.5");
  await page.getByLabel("In stock").fill("2");
  await page.getByRole("switch", { name: "Open to players" }).click();
  await shot(page, "shop-gm");
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  const phone = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const item = { id: "i1", name: "Potion of Healing", priceCp: 750, stock: 2 };
  await start(phone, "player", { shops: [{ id: "s1", name: "The Copper Heron", description: "Smells of rain.", open: true, items: [item, { id: "i2", name: "A castle", priceCp: 9_000_000 }] }] });
  await openCampaign(phone);
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.getByRole("combobox", { name: "Campaign section" }).click();
  await phone.getByRole("option", { name: "Shops" }).click();
  await expect(phone.getByText("In the purse: 19 gp")).toBeVisible();
  await expect(phone.getByRole("button", { name: "Buy A castle" })).toBeDisabled();
  await phone.getByLabel("How many Potion of Healing").fill("2");
  await phone.getByRole("button", { name: "Buy Potion of Healing" }).click();
  await phone.getByRole("alertdialog").getByRole("button", { name: "Buy" }).click();
  await expect(phone.getByText("In the purse: 4 gp")).toBeVisible();
  await expect(phone.getByText("Sold out")).toBeVisible();
  await shot(phone, "shop-phone");
  expect(await sideways(phone)).toBeLessThanOrEqual(0);
  await phone.close();
});

test("the world's calendar: days pass, and what happened is on the timeline", async ({ page }) => {
  await start(page, "dm");
  await openCampaign(page);
  await section(page, "Calendar");
  await page.getByRole("tab", { name: "In the world" }).click();
  await page.getByRole("button", { name: "12 months of 30 days" }).click();
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByText("2 Month I, 1").first()).toBeVisible();
  await page.getByRole("button", { name: "Add an event" }).click();
  await page.getByLabel("What happened").fill("The siege begins");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: /The siege begins$/ }).first()).toBeVisible();
  await shot(page, "world-calendar");
  await page.getByText("Months, days and moons").click();
  const months = page.getByRole("textbox", { name: /^Months/ });
  await months.fill("Rainfall 20\nHighsun 35");
  await months.blur();
  await expect(page.getByText("2 Rainfall, 1").first()).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await shot(page, "world-calendar-phone");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("session zero: a limit told in private reaches the GM without a name", async ({ page, browser }) => {
  await start(page, "player", { zero: { tone: "Grim, with jokes.", expectations: "", limits: [] } });
  await openCampaign(page);
  await section(page, "Rules");
  await page.getByRole("tab", { name: "Session zero" }).click();
  await expect(page.getByText("Grim, with jokes.")).toBeVisible();
  await page.getByRole("textbox", { name: "Private limit" }).fill("Spiders");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Spiders")).toBeVisible();
  await shot(page, "zero-player");

  const gm = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await start(gm, "dm", {}, { limits: [{ id: "l1", text: "Spiders", kind: "line" }] });
  await openCampaign(gm);
  await section(gm, "Rules");
  await gm.getByRole("tab", { name: "Session zero" }).click();
  await expect(gm.getByText("Spiders")).toBeVisible();
  await expect(gm.getByRole("main").getByText("Aria")).toHaveCount(0);
  await gm.getByRole("button", { name: "Show everyone" }).click();
  await expect(gm.getByText("Spiders")).toHaveCount(2);
  await shot(gm, "zero-gm");
  await gm.close();
});

test("the display shows what the GM picks, and a prepared fight says how hard it is", async ({ page }) => {
  await start(page, "dm", { handouts: [{ id: "h1", title: "A torn letter", body: "Meet me at the mill.", updatedAt: AT }] });
  await openCampaign(page);
  await page.getByRole("button", { name: "Display for the table" }).click();
  const [tv] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Open the display" }).click()]);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await page.bringToFront();
  const open = async () => {
    if (!(await page.getByRole("group", { name: "What it shows" }).isVisible())) await page.getByRole("button", { name: "Display for the table" }).click();
  };
  await open();
  await page.getByRole("button", { name: "Handout", exact: true }).click();
  await expect(tv.getByText("Meet me at the mill.")).toBeVisible();
  await tv.screenshot({ path: "e2e-screenshots/table-display-handout.png" });
  await page.getByRole("button", { name: "Countdown" }).click();
  await expect(tv.getByRole("timer")).toContainText(/09:|10:00/);
  await tv.screenshot({ path: "e2e-screenshots/table-display-countdown.png" });
  await shot(page, "display-picker");
  await page.keyboard.press("Escape");

  await section(page, "Combat");
  await page.getByRole("button", { name: "New fight" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Search the compendium" }).fill("Ogre");
  await dialog.getByRole("button", { name: "Add to this fight" }).first().click();
  await expect(dialog.getByRole("status", { name: "Difficulty" })).toContainText("High");
  await shot(page, "difficulty");
});

test("the keepsake book prints the chapters that were picked", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute("data-printed", document.querySelector(".classic-sheet")?.textContent ?? "");
  });
  const { appearance } = JSON.parse(read("../src/core/fixtures/formats/latest-backup.json")).characters[0];
  const portrait = `data:image/png;base64,${readFileSync(new URL("../public/icon-512.png", import.meta.url)).toString("base64")}`;
  await start(page, "player", {}, { appearance: { ...appearance, portrait } });
  await nav(page, "Characters").click();
  await page
    .getByRole("button", { name: /Aria Vell/ })
    .first()
    .click();
  await page
    .getByRole("tab", { name: /Notebook/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Keepsake book" }).click();
  await expect(page.getByRole("dialog").getByText("Grew up by the river.")).toBeVisible();
  // The portrait has its own place above the name, over no text.
  const picture = await page.getByRole("dialog").locator("article img").boundingBox();
  const title = await page.getByRole("dialog").getByRole("heading", { level: 1 }).boundingBox();
  expect(picture!.width).toBeGreaterThan(150);
  expect(picture!.y + picture!.height).toBeLessThanOrEqual(title!.y);
  await shot(page, "keepsake");
  await page.getByRole("button", { name: "Print or save as PDF" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", /Grew up by the river\./);
  await page.emulateMedia({ media: "print" });
  await shot(page, "keepsake-print");
});

test("packs are found online only when asked, and installed after the check", async ({ page }) => {
  const asked: string[] = [];
  const index = await page.request.get("./registry/index.json");
  await page.route("https://weavercom.github.io/registry/**", async (route) => {
    asked.push(route.request().url());
    const file = new URL(route.request().url()).pathname;
    await route.fulfill({ body: file.endsWith("index.json") ? await index.body() : await (await page.request.get(`.${file}`)).body() });
  });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Packs").click();
  await page.getByRole("button", { name: "Find packs online" }).click();
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Look for packs" }).click();
  await page.getByRole("textbox", { name: "Search online packs" }).fill("weather");
  await page.getByRole("button", { name: "Install Table Starters" }).click();
  await expect(page.getByText("Installed (version 1.0.0)")).toBeVisible();
  await shot(page, "finder");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("the test bench tries a pack of your own", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Workshop").click();
  await page.getByLabel("New pack name").fill("My things");
  await page.getByRole("button", { name: "New pack", exact: true }).click();
  await page.getByRole("combobox", { name: "Kind of entry" }).click();
  await page.getByRole("option", { name: "Species" }).click();
  await page.getByRole("button", { name: "Add from template" }).click();
  await page.getByRole("button", { name: "Try the pack" }).click();
  await expect(page.getByText("1 character made, no problems.")).toBeVisible();
  await shot(page, "bench");
});
