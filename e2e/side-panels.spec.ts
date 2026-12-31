// The panel at the side of pages that aren't someone's: on computers their title, buttons and places stand on it.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1024, height: 600 },
]) {
  test(`pages with a panel at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const nav = (name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });
    /** The page itself never scrolls, the notice about where data is kept included. */
    const still = async (name: string) => {
      await page.screenshot({ path: `e2e-screenshots/side-${name}-${viewport.width}.png` });
      expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector("main")!.scrollHeight - document.querySelector("main")!.clientHeight])).toEqual([
        0, 0,
      ]);
    };
    await page.goto("./");

    await nav("Help").click();
    const topics = page.getByRole("navigation", { name: "Help topics" });
    await topics.getByRole("button", { name: "Privacy" }).click();
    await expect(topics.getByRole("button", { name: "Privacy" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("article").getByRole("heading", { name: "Privacy" })).toBeVisible();
    await still("help");

    await nav("Packs").click();
    await expect(page.locator("header.panel").getByText("Choose files…")).toBeVisible();
    await page.locator("header.panel").getByRole("button", { name: "Find packs online" }).click();
    await expect(page.getByRole("heading", { name: "Find packs online" })).toBeInViewport();
    await still("packs");

    await nav("Settings").click();
    await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Backup" }).click();
    const places = page.getByRole("navigation", { name: "Settings" });
    await expect(places.getByRole("button", { name: "Backup" })).toHaveCSS("font-weight", "700");
    await expect(places.getByRole("button", { name: "Appearance" })).toHaveCSS("font-weight", "400");
    await still("settings");
    const backup = readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url));
    await page.locator('main input[type="file"]').first().setInputFiles({ name: "b.json", mimeType: "application/json", buffer: backup });
    await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);

    await nav("Campaigns").click();
    await expect(page.locator("header.panel").getByRole("button", { name: "New campaign" })).toBeVisible();
    await still("campaigns");
    await nav("Characters").click();
    await page.getByRole("button", { name: "All characters" }).click();
    await page.locator("header.panel").getByRole("button", { name: "More actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Export all" })).toBeVisible();
    await page.keyboard.press("Escape");
    await still("characters");
  });
}
