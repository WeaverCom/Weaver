// Screenshots of the main screens, for the README and to see each change at a glance (CI artifact).
import { test, type Page } from "@playwright/test";

const shots = "e2e-screenshots";
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

for (const scheme of ["dark", "light"] as const) {
  test(`main screens (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // A day without a holiday's decoration, so the pictures don't depend on when they're taken.
    await page.clock.setFixedTime(new Date("2027-03-10T12:00:00"));
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    await page.getByRole("heading", { name: "Make a character, one choice at a time." }).waitFor();
    await page.screenshot({ path: `${shots}/${scheme}-welcome.png` });
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${scheme}-character.png` });
    await nav(page, "Compendium").click();
    await page.getByRole("textbox", { name: "Search the compendium" }).fill("Fireball");
    await page.getByRole("list", { name: "Results" }).getByRole("button").first().click();
    await page.screenshot({ path: `${shots}/${scheme}-compendium.png` });
    await nav(page, "Campaigns").click();
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await page.getByRole("dialog").getByRole("textbox").first().fill("The Lantern Road");
    await page.getByRole("button", { name: "Create" }).click();
    await page.getByRole("button", { name: /^Combat$/ }).click();
    await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
    await page
      .getByRole("button", { name: /to the fight/ })
      .first()
      .click();
    await page.getByRole("textbox", { name: "Search the compendium" }).fill("");
    await page.screenshot({ path: `${shots}/${scheme}-combat.png` });
  });
}

test("undo in the banner, dice button in the corner", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page.getByRole("button", { name: "New character" }).last().click();
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Fighter/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page.screenshot({ path: `${shots}/build-undo.png` });
  await page.getByRole("tab", { name: /Play/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${shots}/play-undo.png` });
  await page.getByRole("button", { name: "Open the dice tray" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${shots}/play-undo-tray-open.png` });
});
