// Sharing a campaign online: the player is asked about their hero, reads what would be shared, and only a yes lets it go along.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { campaignSection, pickPlace } from "./menus";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e-screenshots/share-campaign-${name}.png` });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function saved(page: Page, press: () => Promise<void>) {
  await press();
  const plain = page.getByRole("dialog", { name: "Save this file with a password?" }).getByRole("button", { name: "Save file" });
  const [download] = await Promise.all([page.waitForEvent("download"), plain.click()]);
  return { name: download.suggestedFilename(), mimeType: "application/json", buffer: readFileSync(await download.path()) };
}

/** Messages about files just added lie over the page for a few seconds: closed one by one, front first. */
async function closeMessages(page: Page) {
  const messages = page.locator("[data-sonner-toast]");
  await expect(async () => {
    if (await messages.count()) await page.locator("[data-sonner-toast][data-front=true] [data-close-button]").click({ timeout: 500 });
    await expect(messages).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
}

test("a hero goes along only when its player says yes", async ({ page: gm, browser }) => {
  test.setTimeout(120_000);
  await open(gm);
  const nav = (page: Page, name: RegExp) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name });
  await nav(gm, /^Campaigns/).click();
  await gm.getByRole("button", { name: "New campaign" }).first().click();
  await gm.getByRole("dialog").getByRole("textbox", { name: "Name" }).fill("Salt Road");
  await gm.getByRole("button", { name: "Create" }).click();
  const share = () => saved(gm, () => gm.getByRole("button", { name: "Share with players" }).click());

  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const player = await phone.newPage();
  await open(player);
  const menu = async (name: RegExp) => {
    await player.getByRole("button", { name: "Open menu" }).click();
    await nav(player, name).click();
  };
  const join = async (file: Awaited<ReturnType<typeof saved>>) => {
    await menu(/^Campaigns/);
    await player.locator('main input[type="file"][multiple]').first().setInputFiles(file);
  };
  const send = async () => {
    await player.getByRole("button", { name: "Open menu" }).click();
    const file = await saved(player, () => player.getByRole("button", { name: /^Export all/ }).click());
    await player.keyboard.press("Escape");
    await campaignSection(gm, "Party");
    await gm.locator('main input[type="file"]').first().setInputFiles(file);
  };
  await join(await share());
  await pickPlace(player, "Campaign section", "Your characters");
  await player.getByRole("button", { name: "New character in this campaign" }).click();
  await player.getByRole("button", { name: "Quick build" }).click();
  await player.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await player.getByRole("option", { name: /^Wizard/ }).click();
  await player.getByRole("button", { name: "Build me a ready character" }).click();
  await send();
  await expect(gm.getByRole("main").getByRole("button", { name: "New hero", exact: true })).toBeVisible();

  const make = gm.getByRole("dialog", { name: "Make an adventure of it" });
  const making = async () => {
    await gm.getByRole("button", { name: "More actions" }).click();
    await gm.getByRole("menuitem", { name: "Make an adventure of it" }).click();
  };
  await making();
  await make.getByRole("button", { name: "The world and its heroes" }).click();
  await expect(make).toContainText("The player hasn't been asked");
  await expect(make.getByRole("checkbox")).toBeDisabled();
  await shot(gm, "ask");
  await make.getByRole("button", { name: "Ask 1 player" }).click();
  await expect(make).toContainText("Waiting for the player's answer");
  await gm.keyboard.press("Escape");
  await campaignSection(gm, "Overview");

  await join(await share());
  const question = player.getByText("May New hero go along?");
  if (!(await question.isVisible())) await pickPlace(player, "Campaign section", "Overview");
  await expect(question).toBeVisible();
  await closeMessages(player);
  await shot(player, "question-phone");
  await player.getByRole("button", { name: "Look and answer" }).click();
  const answer = player.getByRole("dialog", { name: "May New hero be shared?" });
  await expect(answer.getByRole("region", { name: "What would be shared" })).toContainText("New hero");
  await expect(answer).toContainText("Others may: Play it, nothing more");
  expect(await sideways(player)).toBeLessThanOrEqual(0);
  await shot(player, "answer-phone");
  await answer.getByRole("button", { name: "Yes, share it" }).click();
  await expect(question).toHaveCount(0);
  await send();

  await making();
  await expect(make).toContainText("The player said yes");
  await expect(make.getByRole("checkbox")).toBeChecked();
  // Other terms than the ones the player read: asked again.
  await make.getByRole("combobox", { name: "Others may" }).click();
  await gm.getByRole("option", { name: /CC-BY-4\.0/ }).click();
  await expect(make).toContainText("Changed since the player said yes");
  await make.getByRole("combobox", { name: "Others may" }).click();
  await gm.getByRole("option", { name: "Play it, nothing more" }).click();
  await make.getByRole("button", { name: "Share online…" }).click();
  const online = gm.getByRole("dialog", { name: "Share Salt Road online" });
  await expect(online).toContainText("New hero");
  await expect(online).toContainText("Everyone can see it");
  await shot(gm, "online");
  await gm.setViewportSize({ width: 360, height: 740 });
  expect(await sideways(gm)).toBeLessThanOrEqual(0);
  await shot(gm, "online-phone");
  const [zip] = await Promise.all([gm.waitForEvent("download"), online.getByRole("button", { name: "1. Save the file" }).click()]);
  expect(zip.suggestedFilename()).toBe("salt-road-1.0.0.zip");
  const files = unzipSync(readFileSync(await zip.path()));
  expect(Object.keys(files)).toEqual(["salt-road/pack.json"]);
  expect(JSON.parse(strFromU8(files["salt-road/pack.json"])).content[0].campaign.party).toHaveLength(1);
  await expect(online.getByRole("link", { name: "2. Open the form on GitHub" })).toHaveAttribute("href", /WeaverCom\/community\/issues\/new\?template=share\.yml/);
  await online.getByRole("button", { name: "Close" }).last().click();
  await gm.setViewportSize({ width: 1280, height: 800 });

  // The player changes their mind: the hero stays home from then on.
  await menu(/^Campaigns/);
  await pickPlace(player, "Campaign section", "Your characters");
  await closeMessages(player);
  await player.getByRole("button", { name: "You said it may be shared" }).click();
  await answer.getByRole("button", { name: "No, leave it out" }).click();
  await expect(player.getByRole("button", { name: "You said not to share it" })).toBeVisible();
  await shot(player, "standing-phone");
  await send();
  await making();
  await expect(make).toContainText("The player said no");
  await expect(make.getByRole("checkbox")).toBeDisabled();
  await phone.close();
});
