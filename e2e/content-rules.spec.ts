// A GM forbids a single class: the builder follows, and the GM can make an exception.
import { expect, type Page, test } from "@playwright/test";
import { campaignSection, pickPlace } from "./menus";

const nav = async (page: Page, name: RegExp) => {
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();
};
const section = async (page: Page, name: string) => {
  if (page.viewportSize()!.width < 768) await pickPlace(page, "Campaign section", name);
  else await campaignSection(page, name);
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

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test(`a locked character keeps a step open until the player goes on (${device})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Fighter/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();

    // A campaign that locks characters and doesn't allow the way this one's scores were made.
    await nav(page, /^Campaigns/);
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await page.getByRole("dialog").getByRole("textbox").first().fill("Strict table");
    await page.getByRole("button", { name: "Create" }).click();
    await section(page, "Party");
    await page.getByRole("combobox", { name: "Add one of your characters" }).click();
    await page.getByRole("option").first().click();
    await section(page, "Rules");
    await page.getByRole("checkbox", { name: /^Lock finished characters/ }).check();
    await page.getByRole("checkbox", { name: "Standard array" }).uncheck();

    await nav(page, /^Characters/);
    const step = (name: string) =>
      viewport.width < 768 ? pickPlace(page, "Build step", new RegExp(name)) : page.getByRole("navigation", { name: "Build steps" }).getByRole("button", { name }).click();
    await step("Ability scores");
    const locked = page.getByText("Locked by your GM");
    await expect(locked).toHaveCount(0);
    await page
      .getByRole("tab", { name: "Rolled or manual" })
      .or(page.getByRole("button", { name: "Rolled or manual" }))
      .first()
      .click();
    const strength = page.getByRole("spinbutton", { name: "Strength base score" });
    await expect(page.getByText("Locks when you go on")).toBeVisible();
    await strength.fill("17");
    // Going elsewhere and coming back doesn't close it either.
    await step("Background");
    await expect(locked).toBeVisible();
    await step("Ability scores");
    await expect(locked).toHaveCount(0);
    await strength.fill("16");
    await page.screenshot({ path: `e2e-screenshots/lock-waits-${device}.png` });
    await page.getByRole("button", { name: "Next: Class" }).click();
    await step("Ability scores");
    await expect(locked).toBeVisible();
    await expect(strength).toHaveValue("16");
    await page.screenshot({ path: `e2e-screenshots/lock-closed-${device}.png` });
  });

test("a page with every character, and a way to make another", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page.getByRole("button", { name: "New character" }).last().click();
  const name = page.getByRole("textbox", { name: "Character name" });
  await name.fill("Ada");
  await name.press("Tab");
  for (const [width, height, hero] of [
    [1280, 800, "Bryn"],
    [360, 740, "Cole"],
  ] as const) {
    await page.setViewportSize({ width, height });
    // While the window changes size, the phone's and the computer's stand on the page together for a moment.
    await expect(page.getByRole("button", { name: "All characters" })).toHaveCount(1);
    await page.getByRole("button", { name: "All characters" }).click();
    await expect(page.getByRole("heading", { name: "Characters" }).last()).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "New character" }).click();
    await expect(name).toHaveValue("New hero");
    await name.fill(hero);
    await name.press("Tab");
  }
  await page.getByRole("button", { name: "All characters" }).click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
  const ada = page.getByRole("main").getByRole("button", { name: /^Ada/ });
  await ada.click();
  await expect(name).toHaveValue("Ada");

  // The colour is one press away, and the character's tile has it too.
  await page.getByRole("button", { name: "Change the colour" }).click();
  await page.getByRole("radio", { name: "Pink" }).click();
  await expect(page.getByRole("radio", { name: "Pink" })).toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "All characters" }).click();
  await expect(ada).toHaveCSS("background-color", "rgb(179, 22, 110)");
});
