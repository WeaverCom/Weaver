// A GM forbids a single class: the builder follows, and the GM can make an exception.
import { expect, type Page, test } from "@playwright/test";
import { pickPlace } from "./menus";

const nav = async (page: Page, name: RegExp) => {
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();
};
const section = async (page: Page, name: string) => {
  if (page.viewportSize()!.width < 768) await pickPlace(page, "Campaign section", name);
  else
    await page
      .getByRole("navigation", { name: "Campaign sections" })
      .getByRole("button", { name: new RegExp(`^${name}`) })
      .click();
};

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test(`a class that is not allowed (${device})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    // A finished Bard, made before the rules.
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Bard/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();

    await nav(page, /^Campaigns/);
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await page.getByRole("dialog").getByRole("textbox").first().fill("Strict table");
    await page.getByRole("button", { name: "Create" }).click();
    await section(page, "Party");
    await page.getByRole("combobox", { name: "Add one of your characters" }).click();
    await page.getByRole("option").first().click();
    await expect(page.getByText("Against the campaign's rules")).toHaveCount(0);

    await section(page, "Rules");
    await page.getByRole("button", { name: "Forbid or require something" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Search" }).fill("bard");
    await dialog.getByRole("group", { name: "Bard", exact: true }).getByRole("button", { name: "Not allowed" }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `e2e-screenshots/content-rules-dialog-${device}.png` });
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("list", { name: "Not allowed" }).getByText("Bard")).toBeVisible();
    await page.getByRole("list", { name: "Not allowed" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `e2e-screenshots/content-rules-${device}.png` });

    // The GM sees who it hits, and can make an exception.
    await section(page, "Party");
    const review = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Against the campaign's rules" }) })
      .last();
    await expect(review).toContainText("Bard");
    await review.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `e2e-screenshots/content-rules-review-${device}.png` });
    await review.getByRole("button", { name: "Make an exception" }).click();
    await expect(review).toContainText("Exception made");
    await review.getByRole("button", { name: "Take back" }).click();
    await expect(review).not.toContainText("Exception made");

    // The player has to choose another class, and Bard isn't on the list.
    await nav(page, /^Characters/);
    await page.getByRole("tab", { name: "Build" }).click();
    const main = page.getByRole("main");
    await main.getByRole("button", { name: "Choose another class" }).click();
    await page.screenshot({ path: `e2e-screenshots/content-rules-build-${device}.png` });
    await page.getByRole("alertdialog").getByRole("button", { name: "Choose another class" }).click();
    await main
      .getByRole("textbox", { name: /Search|Filter|Find/ })
      .first()
      .fill("bar");
    await expect(main.getByText("Barbarian", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(main.getByText("Bard", { exact: true })).toHaveCount(0);
  });
