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
      await page.getByRole("combobox", { name: "Build step", exact: true }).click();
      await page.getByRole("option", { name: /Languages/ }).click();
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
