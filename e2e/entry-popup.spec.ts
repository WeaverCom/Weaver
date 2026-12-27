// A party member's card: names on it open their rules text in a pop-up of its own, once however often they're tapped.
import { expect, test } from "@playwright/test";
import { pickPlace } from "./menus";

for (const [device, viewport] of [
  ["phone", { width: 360, height: 740 }],
  ["computer", { width: 1280, height: 800 }],
] as const)
  test(`an entry opens over the character, once (${device})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Bard/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();
    await page.getByRole("button", { name: "Open menu" }).click();
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: /^Campaigns/ })
      .click();
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await page.getByRole("dialog").getByRole("textbox").first().fill("Pop-ups");
    await page.getByRole("button", { name: "Create" }).click();
    await pickPlace(page, "Campaign section", "Party");
    await page.getByRole("combobox", { name: "Add one of your characters" }).click();
    await page.getByRole("option").first().click();
    await page.setViewportSize(viewport);
    await page.getByRole("main").getByRole("button", { name: "New hero", exact: true }).click();

    const card = page.locator("[data-slot=dialog-content]").filter({ has: page.getByText("Armor Class", { exact: true }) });
    const popup = page.getByRole("dialog", { name: "Bard", exact: true });
    const bard = card.getByRole("button", { name: "Bard", exact: true }).first();
    // Measured once the card has stopped moving in.
    await bard.hover();
    const at = (await bard.boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { clickCount: 6, delay: 5 });
    await expect(popup).toBeVisible();
    await expect(page.locator("[data-slot=dialog-content]")).toHaveCount(2);
    // The card is still there behind it, where it was.
    await expect(card.getByText("Armor Class", { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `e2e-screenshots/entry-popup-${device}.png` });
    const box = (await popup.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);

    // One press goes all the way back to the character.
    await popup.getByRole("button", { name: "Back to New hero" }).click();
    await expect(popup).toHaveCount(0);
    await expect(card).toBeVisible();
    // So does a tap beside it, without closing the character.
    await bard.click();
    await expect(popup).toBeVisible();
    await page.waitForTimeout(500);
    await page.mouse.click(5, 5);
    await expect(popup).toHaveCount(0);
    await expect(card).toBeVisible();
  });
