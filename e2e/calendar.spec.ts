// Finding a date for the next session: the GM (on a computer) asks, a player (on a phone) answers, by files.
import { campaignSection, pickPlace } from "./menus";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const NOW = new Date("2027-01-06T10:00:00");
test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

async function start(page: Page) {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.clock.setFixedTime(NOW);
  await page.goto("./");
}

async function save(page: Page, press: () => Promise<void>) {
  await press();
  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Save file" }).click();
  const text = readFileSync(await (await download).path(), "utf8");
  await expect(page.getByRole("button", { name: "Save file" })).toHaveCount(0);
  return { name: "file.json", mimeType: "application/json", buffer: Buffer.from(text) };
}

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/calendar-${name}.png`, fullPage: true });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the GM asks, a player answers, and a date someone can't make is invalid but stays listed", async ({ page: gm, browser }) => {
  test.setTimeout(120_000);
  await start(gm);
  await gm
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  await gm.getByRole("button", { name: "New campaign" }).first().click();
  await gm.getByRole("dialog").getByRole("textbox").first().fill("Table night");
  await gm.getByRole("button", { name: "Create" }).click();
  const section = (name: string) => campaignSection(gm, name);
  await section("Calendar");
  await shot(gm, "empty");

  // The question: next week by default. The GM's own times come first.
  await gm.getByRole("button", { name: "Ask when everyone can play" }).click();
  await expect(gm.getByRole("button", { name: "Next week" })).toHaveAttribute("aria-pressed", "true");
  const send = gm.getByRole("button", { name: "Ask the players" });
  await expect(send).toBeDisabled();
  await gm.getByRole("button", { name: "Mark all of Fri, Jan 15" }).click();
  // Dragging marks a block.
  const cell = (page: Page, when: string) => page.getByRole("button", { name: new RegExp(`^${when}: `) });
  await cell(gm, "Sat, Jan 16, 6:00 PM").hover();
  await gm.mouse.down();
  await cell(gm, "Sat, Jan 16, 11:00 PM").hover();
  await gm.mouse.up();
  await expect(cell(gm, "Sat, Jan 16, 9:00 PM")).toHaveAttribute("data-state", "free");
  const suggest = async (page: Page, day: string, time: string) => {
    await page.getByRole("button", { name: "Suggest", exact: true }).click();
    await cell(page, `${day}, ${time}`).click();
    await expect(cell(page, `${day}, ${time}`)).toHaveAccessibleName(/suggested date/);
  };
  await suggest(gm, "Thu, Jan 14", "6:00 PM");
  // Picking it again takes it back.
  await cell(gm, "Thu, Jan 14, 6:00 PM").click();
  await expect(cell(gm, "Thu, Jan 14, 6:00 PM")).not.toHaveAccessibleName(/suggested date/);
  await suggest(gm, "Fri, Jan 15", "7:00 PM");
  await suggest(gm, "Sat, Jan 16", "6:00 PM");
  await shot(gm, "ask");
  await send.click();
  await expect(gm.getByRole("listitem").filter({ hasText: "Fri, Jan 15" })).toBeVisible();

  const campaign = await save(gm, () => gm.getByRole("button", { name: "Share with players" }).click());

  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const player = await phone.newPage();
  await start(player);
  await player.getByRole("button", { name: "Open menu" }).click();
  await player
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  await player.locator('main input[type="file"][multiple]').first().setInputFiles(campaign);
  const go = async (name: string) => {
    await pickPlace(player, "Campaign section", name);
  };
  await go("Calendar");
  await expect(player.getByText("Add a character to this campaign (Your characters) to answer.")).toBeVisible();
  await go("Your characters");
  await player.getByRole("button", { name: "New character in this campaign" }).click();
  await expect(player.getByRole("tab", { name: /Build/ })).toBeVisible();
  await player.getByRole("button", { name: "Open menu" }).click();
  await player
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  await player
    .getByRole("main")
    .getByRole("button", { name: /Table night/ })
    .click();
  await expect(player.getByText("Your GM asks when you can play.")).toBeVisible();
  await shot(player, "phone-asked");
  await player.getByRole("button", { name: "Answer" }).click();

  const row = (page: Page, day: string) => page.getByRole("listitem").filter({ hasText: day });
  const thumb = (side: "up" | "down") => row(player, "Fri, Jan 15").getByRole("button", { name: new RegExp(`^Thumbs ${side}`) });
  await thumb("up").tap();
  await expect(thumb("up")).toHaveAttribute("aria-pressed", "true");
  // Busy late on Friday, so 7 to 11 PM can't be; the Saturday is fine.
  await player.getByRole("button", { name: "Busy", exact: true }).tap();
  const late = cell(player, "Fri, Jan 15, 10:00 PM");
  await late.tap();
  await expect(late).toHaveAttribute("data-state", "busy");
  // The thumbs up is a thumbs down while they're busy, and comes back when they aren't.
  await expect(thumb("up")).toHaveAttribute("aria-pressed", "false");
  await expect(thumb("down")).toHaveAttribute("aria-pressed", "true");
  await expect(thumb("up")).toBeDisabled();
  await late.tap();
  await expect(late).not.toHaveAttribute("data-state", "busy");
  await expect(thumb("up")).toHaveAttribute("aria-pressed", "true");
  await expect(thumb("down")).toHaveAttribute("aria-pressed", "false");
  await late.tap();
  await expect(row(player, "Fri, Jan 15")).toContainText("Invalid");
  await expect(row(player, "Fri, Jan 15")).toContainText("Busy: You");
  await row(player, "Sat, Jan 16")
    .getByRole("button", { name: /^Thumbs up/ })
    .tap();
  await suggest(player, "Sat, Jan 16", "8:00 PM");
  expect(await wide(player)).toBeLessThanOrEqual(0);
  await shot(player, "phone-answer");

  await player.getByRole("button", { name: "Open menu" }).click();
  const characters = await save(player, () => player.getByRole("button", { name: /^Export all/ }).click());
  await phone.close();

  await section("Party");
  await gm.locator('main input[type="file"]').first().setInputFiles(characters);
  await expect(gm.getByRole("main").getByRole("button", { name: "New hero", exact: true })).toBeVisible();
  await section("Calendar");
  await expect(row(gm, "Fri, Jan 15")).toContainText("Busy: New hero");
  await expect(row(gm, "Fri, Jan 15").getByRole("button", { name: "Schedule" })).toHaveCount(0);
  const later = row(gm, "8:00 PM");
  await expect(later).toContainText("Suggested by New hero");
  await later.getByRole("button", { name: /^Thumbs down/ }).click();
  await expect(later).toContainText("Invalid");
  await gm.getByRole("button", { name: "Everyone's times" }).click();
  await gm.getByRole("button", { name: /^Friday, January 15/ }).click();
  await shot(gm, "answers");

  // Booked: on the calendar and the campaign's first page.
  await row(gm, "6:00 PM").getByRole("button", { name: "Schedule" }).click();
  await gm.getByLabel("Title").fill("The vault");
  await shot(gm, "booking");
  await gm.getByRole("dialog").getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(gm.getByRole("button", { name: /^Saturday, January 16, session booked/ })).toBeVisible();
  await expect(gm.getByRole("region", { name: "Selected day" })).toContainText("The vault");
  await shot(gm, "booked");
  // A copy for the GM's own calendar.
  const add = gm.getByRole("button", { name: "Add to your calendar" });
  await add.click();
  await expect(gm.getByRole("menuitem", { name: "Google Calendar" })).toHaveAttribute(
    "href",
    /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Table\+night%3A\+The\+vault&dates=/,
  );
  await shot(gm, "add");
  const download = gm.waitForEvent("download");
  await gm.getByRole("menuitem", { name: "Calendar file (.ics)" }).click();
  const ics = await download;
  expect(ics.suggestedFilename()).toBe("weaver-session-2027-01-16.ics");
  expect(readFileSync(await ics.path(), "utf8")).toContain("SUMMARY:Table night: The vault");
  await section("Overview");
  await expect(gm.getByRole("button", { name: /^The vault/ })).toContainText("Sat, Jan 16");

  // The next question shows what's booked already: here, and in another campaign.
  const ask = async () => {
    await section("Calendar");
    await gm.getByRole("button", { name: "Ask when everyone can play" }).click();
  };
  await ask();
  await expect(cell(gm, "Sat, Jan 16, 6:00 PM")).toHaveAccessibleName(/session booked/);
  await gm.getByRole("button", { name: "All campaigns" }).click();
  await gm.getByRole("button", { name: "New campaign" }).first().click();
  await gm.getByRole("dialog").getByRole("textbox").first().fill("Second table");
  await gm.getByRole("button", { name: "Create" }).click();
  await ask();
  await expect(cell(gm, "Sat, Jan 16, 6:00 PM")).toHaveAccessibleName(/session in Table night/);
  // On the day itself, where there's room for its name.
  await expect(gm.getByRole("main").getByText("Table night").first()).toBeVisible();
  await suggest(gm, "Fri, Jan 15", "7:00 PM");
  await cell(gm, "Thu, Jan 14, 6:00 PM").hover();
  await shot(gm, "other-campaign");
  // Few days: the names fit on the hours.
  await gm.getByLabel("First day").fill("2027-01-14");
  await expect(gm.locator('[data-block="other"]')).toContainText("Table night");
  await shot(gm, "few-days");
  await gm.setViewportSize({ width: 360, height: 740 });
  expect(await wide(gm)).toBeLessThanOrEqual(0);
  await expect(gm.getByRole("list", { name: "On these days" })).toContainText("Table night");
  await shot(gm, "phone-other-campaign");
});
