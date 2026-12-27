// A picture to share: made on the device, in both sizes, and saved as a file.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

async function saved(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save the picture" }).click()]);
  const png = readFileSync(await file.path());
  // Width and height stand at bytes 16 and 20 of every PNG.
  return { name: file.suggestedFilename(), size: [png.readUInt32BE(16), png.readUInt32BE(20)], bytes: png.length };
}

test("a character and a campaign become a picture for a post or a story", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page.getByRole("button", { name: "New character" }).last().click();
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
