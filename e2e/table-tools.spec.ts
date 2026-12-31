// The tools for the table: rolls and random tables, shops, the world's calendar, session zero, what the display
// shows, how hard a fight is, the keepsake book, the pack finder and the test bench.
import { campaignSection, pickPlace, openCharacter } from "./menus";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { COMMUNITY_LIST } from "../src/core/registryClient";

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
  for (const k of ["tables", "shops", "worldCalendar", "rolls", "zero", "ledger"]) delete c[k];
  delete c.rules.haggling;
  const aria = { ...backup.characters[0], limits: [], purchases: [], sales: [], ...hero, ...(role === "player" ? { campaignId: c.id } : {}) };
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
const section = (page: Page, name: string) => campaignSection(page, name);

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
    await pickPlace(page, "Campaign section", name);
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
  await pickPlace(phone, "Campaign section", "Shops");
  await expect(phone.getByText("In the purse: 19 gp")).toBeVisible();
  // Too dear as it is, but the price can be talked down.
  await phone.getByRole("button", { name: "Buy A castle" }).click();
  const castle = phone.getByRole("dialog", { name: "Buy 1 × A castle?" });
  await expect(castle.getByRole("button", { name: "Buy" })).toBeDisabled();
  await castle.getByLabel("Price each, in gold").fill("4");
  await expect(castle).toContainText("Aria Vell pays 4 gp.");
  await castle.evaluate((d) => Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)));
  await shot(phone, "haggle-phone");
  await castle.getByRole("button", { name: "Cancel" }).click();
  await phone.getByLabel("How many Potion of Healing").fill("2");
  await phone.getByRole("button", { name: "Buy Potion of Healing" }).click();
  await phone.getByRole("dialog").getByRole("button", { name: "Buy" }).click();
  await expect(phone.getByText("In the purse: 4 gp")).toBeVisible();
  await expect(phone.getByText("Sold out")).toBeVisible();
  await shot(phone, "shop-phone");
  expect(await sideways(phone)).toBeLessThanOrEqual(0);
  await phone.close();
});

test("only the GM gives discounts, when they choose to, and sees what was paid", async ({ page }) => {
  const rope = { id: "i1", name: "Rope", priceCp: 1_000 };
  const purchases = [{ id: "p1", shopId: "s1", item: "i1", name: "Rope", quantity: 2, paidCp: 1_500, at: AT }];
  await start(page, "dm", { shops: [{ id: "s1", name: "The Copper Heron", open: true, items: [rope] }] }, { purchases });
  await openCampaign(page);
  await section(page, "Loot & shops");
  await page.getByRole("tab", { name: "Shops" }).click();
  await page.getByText("What the party bought (1)").click();
  await expect(page.getByRole("list", { name: "What the party bought" })).toContainText("Aria Vell: 2 × Rope15 gp");
  const discounts = page.getByRole("region", { name: "Discounts" });
  await expect(discounts).toHaveCount(0);
  await page.getByRole("combobox", { name: "When a character haggles" }).click();
  await page.getByRole("option", { name: "Only I give discounts" }).click();
  await discounts.getByRole("combobox", { name: "On what" }).click();
  await page.getByRole("option", { name: "Rope" }).click();
  await discounts.getByLabel("% off").fill("25");
  await discounts.getByRole("button", { name: "Give discount" }).click();
  await expect(discounts.getByText("Aria Vell: 25% off Rope")).toBeVisible();
  await discounts.scrollIntoViewIfNeeded();
  await shot(page, "discounts-gm");
  await page.setViewportSize({ width: 360, height: 740 });
  await discounts.scrollIntoViewIfNeeded();
  await shot(page, "discounts-gm-phone");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await discounts.getByRole("button", { name: "Remove Aria Vell: 25% off Rope" }).click();
  await expect(discounts.getByText("25% off")).toHaveCount(0);
});

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test(`the GM hears of a crown bought for a copper, on a ${device}`, async ({ page }) => {
    const crown = { id: "i1", name: "Crown", priceCp: 100_000_000 };
    await start(page, "dm", { shops: [{ id: "s1", name: "The Copper Heron", open: true, items: [crown] }] });
    await openCampaign(page);
    await section(page, "Party");
    await page.setViewportSize(viewport);
    const aria = JSON.parse(read("../src/core/fixtures/formats/latest-backup.json")).characters[0];
    const bought = {
      ...aria,
      limits: [],
      sales: [],
      purchases: [{ id: "p1", shopId: "s1", item: "i1", name: "Crown", quantity: 1, paidCp: 1, at: "2026-12-02T10:00:00.000Z" }],
      inventory: [...aria.inventory, { id: "crown", name: "Crown" }],
      coins: { ...aria.coins, gp: aria.coins.gp + 499, sp: 9, cp: 9 },
      updatedAt: "2026-12-02T10:00:00.000Z",
    };
    const files = { format: "weaver.characters", version: 1, characters: [bought], packs: [] };
    await page
      .locator('main input[type="file"]')
      .first()
      .setInputFiles({ name: "aria.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(files)) });
    const toast = page.locator("[data-sonner-toast]");
    await expect(toast.filter({ hasText: "Aria Vell bought Crown for 1 cp" })).toContainText("Usual price: 1,000,000 gp");
    await expect(toast.filter({ hasText: "Aria Vell added 500 gp by hand" })).toBeVisible();
    await shot(page, `deal-toast-${device}`);

    const bell = page.getByRole("button", { name: /^Notifications, 2 new/ });
    await bell.click();
    const panel = page.getByRole("dialog", { name: "Notifications" });
    await shot(page, `deal-bell-${device}`);
    await panel.getByRole("button", { name: /bought Crown/ }).click();
    await expect(page.getByRole("tab", { name: "Deals and changes" })).toHaveAttribute("aria-selected", "true");
    const line = page.getByRole("main").getByRole("listitem").filter({ hasText: "Bought Crown for 1 cp at The Copper Heron" });
    await expect(panel).toHaveCount(0);
    await expect(line).toBeInViewport();
    await expect(line).toContainText("Usual price: 1,000,000 gp");
    await shot(page, `deal-list-${device}`);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

test("a player pays the price the GM's discount leaves, and can't type another", async ({ page }) => {
  const backup = JSON.parse(read("../src/core/fixtures/formats/latest-backup.json"));
  const deals = [{ id: "d1", to: backup.characters[0].id, percent: 25 }];
  const items = [
    { id: "i1", name: "Rope", priceCp: 1_000 },
    { id: "i2", name: "A castle", priceCp: 9_000_000 },
  ];
  const rules = { ...backup.campaigns[0].rules, haggling: "gm" };
  await start(page, "player", { rules, shops: [{ id: "s1", name: "The Copper Heron", open: true, items, deals }] });
  await openCampaign(page);
  await section(page, "Shops");
  await expect(page.getByText("In the purse: 19 gp")).toBeVisible();
  await expect(page.getByRole("button", { name: "Buy A castle" })).toBeDisabled();
  await shot(page, "discount-player");
  await page.setViewportSize({ width: 360, height: 740 });
  await shot(page, "discount-player-phone");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Buy Rope" }).click();
  const dialog = page.getByRole("dialog", { name: "Buy 1 × Rope?" });
  await expect(dialog).toContainText("Aria Vell pays 7 gp 5 sp.");
  await expect(dialog.getByLabel("Price each, in gold")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Buy" }).click();
  await expect(page.getByText("In the purse: 11 gp 5 sp")).toBeVisible();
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

test("in a fight elsewhere the map makes way for whoever acts, and the party can fill the screen", async ({ page }) => {
  const [hero] = JSON.parse(read("../src/core/fixtures/formats/latest-backup.json")).characters;
  const image = `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
  await start(page, "dm", {
    lore: { types: [{ id: "place", name: "Place" }], entries: [{ id: "coast", typeId: "place", name: "The coast", image, reveal: { mode: "everyone" } }] },
    showing: { entryId: "coast", since: AT },
    combat: { active: true, round: 1, turn: 0, combatants: [{ id: "x1", name: hero.name, characterId: hero.id, initiative: 12 }] },
  });
  await openCampaign(page);
  await page.getByRole("button", { name: "Display for the table" }).click();
  const [tv] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Open the display" }).click()]);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await expect(tv.getByRole("heading", { name: hero.name })).toBeVisible();
  const map = tv.getByRole("combobox", { name: "Map", exact: true });
  await expect(map).toHaveCount(0);

  const menu = page.getByRole("group", { name: "What it shows" });
  // It may still be open, or close by itself as the windows change places: start from closed.
  const openMenu = async () => {
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await page.getByRole("button", { name: "Display for the table" }).click();
  };
  const choose = async (name: string) => {
    await page.bringToFront();
    await openMenu();
    await menu.getByRole("button", { name, exact: true }).click();
  };
  await choose("Characters");
  await expect(tv.getByRole("list", { name: "Party" }).getByRole("listitem")).toHaveCount(1);
  await expect(tv.getByRole("list", { name: "Party" }).locator("[aria-current]")).toContainText(hero.name);
  await tv.screenshot({ path: "e2e-screenshots/display-party.png" });
  await choose("Map");
  await expect(map).toBeVisible();
  await choose("Follow the game");
  await expect(map).toHaveCount(0);

  // The display changes it too, through the GM's window and, once that one is closed, by itself.
  const here = tv.getByRole("group", { name: "What it shows" });
  await tv.bringToFront();
  await tv.getByRole("button", { name: "What it shows" }).click();
  await here.getByRole("button", { name: "Characters", exact: true }).click();
  await expect(tv.getByRole("list", { name: "Party" }).getByRole("listitem")).toHaveCount(1);
  await page.bringToFront();
  await openMenu();
  await expect(menu.getByRole("button", { name: "Characters", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.close();
  await here.getByRole("button", { name: "Latest rolls" }).click();
  await expect(tv.getByRole("list", { name: "Party" })).toHaveCount(0);
  await tv.reload();
  await expect(tv.getByText("Round 1")).toBeVisible();
  await expect(tv.getByRole("list", { name: "Party" })).toHaveCount(0);
});

test("the keepsake book prints the chapters that were picked", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute("data-printed", document.querySelector(".classic-sheet")?.textContent ?? "");
  });
  const { appearance } = JSON.parse(read("../src/core/fixtures/formats/latest-backup.json")).characters[0];
  const portrait = `data:image/png;base64,${readFileSync(new URL("../public/icon-512.png", import.meta.url)).toString("base64")}`;
  await start(page, "player", {}, { appearance: { ...appearance, portrait } });
  await nav(page, "Characters").click();
  await openCharacter(page, /Aria Vell/);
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
  // The example packs, as the website publishes them for older versions, stand in for the community list.
  const hub = COMMUNITY_LIST.replace("index.json", "");
  await page.route(`${hub}**`, async (route) => {
    asked.push(route.request().url());
    await route.fulfill({ body: await (await page.request.get(`./registry/${route.request().url().slice(hub.length)}`)).body() });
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
  await expect(page.getByRole("link", { name: "Report it" })).toHaveAttribute("href", /content_report\.yml/);
  const finder = page.getByRole("region", { name: "Find packs online" });
  await finder.screenshot({ path: "e2e-screenshots/table-finder.png" });
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await finder.screenshot({ path: "e2e-screenshots/table-finder-phone.png" });
});

test("a pack of your own is handed in from the Workshop", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await nav(page, "Workshop").click();
  await page.getByLabel("New pack name").fill("My things");
  await page.getByRole("button", { name: "New pack", exact: true }).click();
  await page.getByRole("combobox", { name: "Kind of entry" }).click();
  await page.getByRole("option", { name: "Species" }).click();
  await page.getByRole("button", { name: "Add from template" }).click();
  await page.getByRole("button", { name: "Share online…" }).click();
  const online = page.getByRole("dialog", { name: "Share My things online" });
  await expect(online).toContainText("Everyone can see it");
  const [zip] = await Promise.all([page.waitForEvent("download"), online.getByRole("button", { name: "1. Save the file" }).click()]);
  expect(Object.keys(unzipSync(readFileSync(await zip.path())))).toEqual(["my-things/pack.json"]);
  await expect(online.getByRole("link", { name: "2. Open the form on GitHub" })).toHaveAttribute("href", /WeaverCom\/community\/issues\/new\?template=share\.yml&title=My\+things/);
  await shot(page, "share-pack");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "share-pack-phone");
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
