import { readFileSync } from "node:fs";
import { pickPlace } from "./menus";
import { expect, test } from "@playwright/test";

/** Choosing the languages a character knows, from the packs' language entries. */
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 360, height: 740 },
]) {
  test(`choose languages at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const phone = viewport.width < 768;
    await page.setViewportSize(viewport);
    await page.goto("./");
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Fighter/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();
    if (phone) {
      await pickPlace(page, "Build step", /Languages/);
    } else
      await page
        .getByRole("navigation", { name: "Build steps" })
        .getByRole("button", { name: /Languages/ })
        .click();

    const known = page.getByRole("list", { name: "Languages you know" });
    await expect(known).toContainText("Common · Starting languages");
    // Quick build chose two: hand them back and choose again.
    await expect(page.getByText("2 of 2 chosen")).toBeVisible();
    for (let i = 0; i < 2; i++)
      await page
        .getByRole("button", { name: /^Remove / })
        .first()
        .click();
    await expect(page.getByText("0 of 2 chosen")).toBeVisible();
    if (!phone) {
      // A long name wraps: its button stays clear of the row under it, also in a short window.
      const add = await page.getByRole("button", { name: "Add Common Sign Language" }).boundingBox();
      const rules = await page.getByRole("button", { name: "All the rules", exact: true }).boundingBox();
      expect(add!.y + add!.height).toBeLessThanOrEqual(rules!.y);
    }
    for (const name of ["Elvish", "Goblin"]) {
      const option = page.getByRole("option", { name: new RegExp(`^${name}`) });
      await page.getByLabel("Search language options").fill(name);
      await option.click();
      await page.getByRole("button", { name: `Add ${name}` }).click();
      await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
    }
    await expect(page.getByText("2 of 2 chosen")).toBeVisible();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    // One can be given back.
    await page.getByRole("button", { name: "Remove Goblin" }).click();
    await expect(page.getByText("1 of 2 chosen")).toBeVisible();
    await expect(page.getByRole("listbox")).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    if (!phone) expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)).toBeLessThanOrEqual(1);
  });
}

/** A place in the campaign's world has a language: whoever spent their background there speaks it. */
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 360, height: 740 },
]) {
  test(`a place's language is always known at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const phone = viewport.width < 768;
    const backup = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8"));
    const [c] = backup.campaigns;
    const aria = { ...backup.characters[0], campaignId: c.id };
    backup.characters = [aria];
    backup.campaigns = [{ ...c, party: [aria] }];
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    await page.getByRole("navigation").getByRole("button", { name: "Settings" }).click();
    await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
    await page
      .locator('main input[type="file"]')
      .first()
      .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);
    await page.setViewportSize(viewport);
    const go = async (name: string) => {
      if (phone)
        await page
          .getByRole("button", { name: /^(Open )?menu$/i })
          .first()
          .click();
      await page.getByRole("button", { name }).first().click();
    };

    // The GM changes the language; the character follows.
    await go("Campaigns");
    await page
      .getByRole("main")
      .getByRole("button", { name: /Fixture campaign/ })
      .first()
      .click();
    await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "World", exact: true }).click();
    if (await page.getByRole("button", { name: /^Bellmouth/ }).count())
      await page
        .getByRole("button", { name: /^Bellmouth/ })
        .first()
        .click();
    const language = page.getByRole("main").getByLabel("Language", { exact: true });
    await expect(language).toHaveValue("Tidespeech");
    await language.fill("Bell Cant");
    await language.press("Enter");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/place-language-${viewport.width}.png` });

    await go("Characters");
    if (phone) await pickPlace(page, "Build step", /Languages/);
    else
      await page
        .getByRole("navigation", { name: "Build steps" })
        .getByRole("button", { name: /Languages/ })
        .click();
    await expect(page.getByRole("list", { name: "Languages you know" })).toContainText("Bell Cant · Bellmouth");
  });
}

/** The GM lets characters start with more kinds of language than the ruleset does. */
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 360, height: 740 },
]) {
  test(`a campaign adds starting languages at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const phone = viewport.width < 768;
    const backup = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8"));
    const [c] = backup.campaigns;
    const aria = { ...backup.characters[0], campaignId: c.id, languages: { picks: [], optional: false } };
    backup.characters = [aria];
    backup.campaigns = [{ ...c, party: [aria], rules: { ...c.rules, startingLanguages: [] } }];
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    await page.getByRole("navigation").getByRole("button", { name: "Settings" }).click();
    await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
    await page
      .locator('main input[type="file"]')
      .first()
      .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);
    await page.setViewportSize(viewport);
    const go = async (name: string) => {
      if (phone)
        await page
          .getByRole("button", { name: /^(Open )?menu$/i })
          .first()
          .click();
      await page.getByRole("button", { name }).first().click();
    };
    const languages = async () => {
      if (phone) await pickPlace(page, "Build step", /Languages/);
      else
        await page
          .getByRole("navigation", { name: "Build steps" })
          .getByRole("button", { name: /Languages/ })
          .click();
    };
    const search = page.getByLabel("Search language options");
    const infernal = page.getByRole("option", { name: /^Infernal/ });

    await go("Characters");
    await languages();
    await expect(page.getByText("5th Edition (2024 rules): Standard languages. Others come from features and places, or if your GM allows them.")).toBeVisible();
    await search.fill("Infernal");
    await expect(infernal).toHaveCount(0);

    await go("Campaigns");
    await page
      .getByRole("main")
      .getByRole("button", { name: /Fixture campaign/ })
      .first()
      .click();
    if (phone) await pickPlace(page, "Campaign section", "Rules");
    else await page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Rules", exact: true }).click();
    const kinds = page.getByRole("group", { name: "Starting languages" });
    await expect(kinds.getByRole("checkbox", { name: "Standard" })).toBeDisabled();
    await kinds.getByRole("checkbox", { name: "Rare" }).check();
    await kinds.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `e2e-screenshots/starting-languages-rule-${viewport.width}.png` });

    await go("Characters");
    await languages();
    await expect(page.getByText("Your campaign also allows: Rare.")).toBeVisible();
    await search.fill("Infernal");
    await infernal.click();
    await page.screenshot({ path: `e2e-screenshots/starting-languages-${viewport.width}.png` });
    await page.getByRole("button", { name: "Add Infernal" }).click();
    await expect(page.getByText("1 of 2 chosen")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (!phone) expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
  });
}
