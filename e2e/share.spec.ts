// A picture to share: made on the device, in both sizes, and saved as a file.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { newCharacter } from "./menus";

async function saved(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save the picture" }).click()]);
  const png = readFileSync(await file.path());
  // Width and height stand at bytes 16 and 20 of every PNG.
  return { name: file.suggestedFilename(), size: [png.readUInt32BE(16), png.readUInt32BE(20)], bytes: png.length };
}

test("a character and a campaign become a picture for a post or a story", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("textbox", { name: "Character name" }).fill("Isla / Fenn");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Share a picture" }).click();
  await expect(page.getByRole("img", { name: "Picture of Isla / Fenn" })).toBeVisible();
  const post = await saved(page);
  expect(post).toMatchObject({ name: "Isla-Fenn-post.png", size: [1080, 1350] });
  // A blank picture is a few kilobytes.
  expect(post.bytes).toBeGreaterThan(20_000);
  await page.getByRole("tab", { name: "Story" }).click();
  await expect.poll(async () => (await saved(page)).size).toEqual([1080, 1920]);
  await page.getByRole("tab", { name: "Tapestry" }).click();
  await expect(page.getByText("Play a session, and its first band is sewn here.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save the picture" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  await page.getByRole("button", { name: "Look around a sample" }).click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Share a picture" }).click();
  expect((await saved(page)).size).toEqual([1080, 1350]);
});

test("what happens in Play is sewn on the tapestry, and Undo takes it off again", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("button", { name: /Quick build/ }).click();
  await page.getByRole("combobox", { name: "Class for a quick start" }).click();
  await page.getByRole("option", { name: "Fighter" }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page.getByRole("tab", { name: /^Play/ }).click();
  const tapestry = async (open: () => Promise<void>) => {
    await page.getByRole("button", { name: "More actions" }).first().click();
    await page.getByRole("menuitem", { name: "Share a picture" }).click();
    await page.getByRole("tab", { name: "Tapestry" }).click();
    await open();
    await page.keyboard.press("Escape");
  };
  await page.getByLabel("Amount").fill("3");
  await page.getByRole("button", { name: "Take damage" }).click();
  await tapestry(async () => {
    const file = await saved(page);
    expect(file.name).toMatch(/-tapestry-post\.png$/);
    expect(file.bytes).toBeGreaterThan(20_000);
  });
  await page.getByRole("button", { name: "Undo" }).first().click();
  await tapestry(() => expect(page.getByText("Play a session, and its first band is sewn here.")).toBeVisible());
});
