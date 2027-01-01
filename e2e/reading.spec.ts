// Weaver's standard for reading (docs/READING.md) on computers: every page, with a character and a campaign open, at a
// common size and on a large screen, where lines would run too long. Phones: phone-layout.spec.ts.
import { expect, test } from "@playwright/test";
import { campaignSection, newCharacter } from "./menus";
import { hardToRead } from "./readable";

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
])
  test(`every page is easy to read at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    const reads = async (what: string) => {
      await page.waitForTimeout(150);
      await page.evaluate(() => {
        for (const d of document.querySelectorAll<HTMLDetailsElement>("main details")) d.open = true;
      });
      expect.soft(await hardToRead(page), what).toEqual([]);
    };
    const main = (name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

    await reads("First page");
    await newCharacter(page);
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Wizard/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();
    const steps = page.getByRole("navigation", { name: "Build steps" }).getByRole("button");
    await expect(steps.first()).toBeVisible();
    for (let i = 0; i < (await steps.count()); i++) {
      await steps.nth(i).click();
      await reads(`Build, ${await steps.nth(i).textContent()}`);
    }
    // A ready character gets any species: each is looked at once chosen, not only the one this run happened to draw.
    const change = page.getByRole("main").getByRole("button", { name: "Change", exact: true });
    const options = page.getByRole("listbox", { name: "species options" }).getByRole("option");
    await steps.filter({ hasText: "Species" }).click();
    await change.click();
    for (const name of ["Dragonborn", "Dwarf", "Elf", "Gnome", "Goliath", "Halfling", "Human", "Orc", "Tiefling"]) {
      if (name !== "Dragonborn") await change.click();
      await page.getByRole("textbox", { name: "Search species options" }).fill(name);
      await expect(options).toHaveCount(1);
      await options.click();
      await page.getByRole("button", { name: `Choose ${name}`, exact: true }).click();
      await reads(`Species, ${name}`);
    }
    for (const tab of ["Sheet", "Play", "Notebook"]) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      await reads(tab);
    }

    for (const name of ["Compendium", "Packs", "Workshop"]) {
      await main(name).click();
      await reads(name);
    }
    for (const [name, list] of [
      ["Settings", "Settings"],
      ["Help", "Help topics"],
    ]) {
      await main(name).click();
      const places = page.getByRole("navigation", { name: list, exact: true }).getByRole("button");
      await expect(places.first()).toBeVisible();
      for (let i = 0; i < (await places.count()); i++) {
        await places.nth(i).click();
        await reads(`${name}, ${await places.nth(i).textContent()}`);
      }
    }

    await main("Campaigns").click();
    await reads("Campaigns");
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await reads("New campaign");
    await page.getByRole("dialog").getByRole("textbox").first().fill("The Hundred Islands");
    await page.getByRole("button", { name: "Create" }).click();
    for (const section of ["Overview", "Party", "Combat", "World", "Sessions", "Rules", "Connection"]) {
      await campaignSection(page, section);
      await reads(`Campaign, ${section}`);
    }
  });
