// Notifications: news in an updated campaign, the bell, where opening one leads, and turning a kind off.
import { pickPlace } from "./menus";
import { expect, test, type Page } from "@playwright/test";

const AT = "2027-01-04T10:00:00.000Z";
const phone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;
const file = (more: object) => ({
  name: "c.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({ format: "weaver.campaign", version: 1, campaign: { id: "c1", name: "Table night", role: "player", ruleset: "5e-2024", createdAt: AT, updatedAt: AT, ...more } }),
  ),
});
async function nav(page: Page, name: string) {
  if (phone(page)) await page.getByRole("button", { name: "Open menu" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
}
const pick = (page: Page) => page.locator('main input[type="file"][multiple]').first();
const booking = { id: "b", title: "The vault", start: "2027-01-08T19:00:00.000Z", minutes: 240 };
const poll = { id: "p", title: "", minutes: 240, windows: [{ start: "2027-01-12T18:00:00.000Z", end: "2027-01-13T00:00:00.000Z" }], createdAt: AT };
const handout = { id: "h", kind: "handout", title: "A torn letter", body: "Come alone.", updatedAt: AT };

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test.describe(device, () => {
    test.use({ viewport, reducedMotion: "reduce" });

    test("news from the GM reaches the bell and leads to where it happened", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
      await page.clock.setFixedTime(new Date(AT));
      await page.goto("./");
      const bell = page.getByRole("button", { name: /^Notifications/ });
      await expect(bell).toHaveCount(1);
      await bell.click();
      await expect(page.getByText("Nothing new in your campaigns.")).toBeVisible();
      await page.keyboard.press("Escape");

      // Joining a campaign isn't news; what the GM adds later is.
      await nav(page, "Campaigns");
      await pick(page).setInputFiles(file({}));
      await expect(page.getByRole("heading", { name: "Table night" })).toBeVisible();
      await expect(bell).toHaveAccessibleName("Notifications");
      // On a phone the message lies over "All campaigns", and stays for as long as a mouse rests on it.
      const joined = page.locator("[data-sonner-toast]").filter({ hasText: "Joined Table night." });
      await joined.locator("[data-close-button]").click();
      await expect(joined).toHaveCount(0);
      await page.getByRole("button", { name: "All campaigns" }).click();
      await pick(page).setInputFiles(file({ handouts: [handout], schedule: { polls: [poll], bookings: [booking] } }));
      await expect(bell).toHaveAccessibleName("Notifications, 3 new");
      await expect(page.locator("[data-sonner-toast]").filter({ hasText: "3 new notifications" })).toBeVisible();

      await bell.click();
      const panel = page.getByRole("dialog", { name: "Notifications" });
      await expect(panel.getByRole("listitem")).toHaveCount(3);
      const box = await panel.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height).toBe(true);
      await page.screenshot({ path: `e2e-screenshots/notifications-${device}.png` });
      await panel.getByRole("button", { name: /From your GM: A torn letter/ }).click();
      await expect(page.getByRole("main").getByText("A torn letter").first()).toBeVisible();
      await expect(bell).toHaveAccessibleName("Notifications");

      await bell.click();
      await panel.getByRole("button", { name: /Your GM asks when you can play/ }).click();
      await expect(page.getByRole("region", { name: "Next session" })).toBeVisible();

      // Kept, and not told again; a day before the session comes a reminder.
      await page.clock.setFixedTime(new Date("2027-01-07T22:00:00.000Z"));
      await page.reload();
      await expect(bell).toHaveAccessibleName("Notifications, 1 new");
      await bell.click();
      await expect(panel.getByRole("listitem").first()).toContainText("You play soon");
      await panel.getByRole("button", { name: "Clear" }).click();
      await expect(panel.getByText("Nothing new in your campaigns.")).toBeVisible();
      await page.keyboard.press("Escape");

      // Turned off: a cancelled session isn't told.
      await nav(page, "Settings");
      if (phone(page)) {
        await pickPlace(page, "Settings", "Notifications");
      } else await page.getByRole("main").getByRole("button", { name: "Notifications" }).click();
      await page.screenshot({ path: `e2e-screenshots/notification-settings-${device}.png` });
      await page.getByRole("switch", { name: "Sessions" }).click();
      await nav(page, "Campaigns");
      await pick(page).setInputFiles(file({ handouts: [handout, { ...handout, id: "h2", title: "A map" }] }));
      await expect(page.locator("[data-sonner-toast]").filter({ hasText: "From your GM: A map" })).toBeVisible();
      await expect(bell).toHaveAccessibleName("Notifications, 1 new");
    });
  });

test.describe("phone, by touch", () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

  // A tap on the menu or search opens it before the list hears of the tap: the list once stayed, on top of them.
  test("the list gives way to the menu and to search", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    const list = page.getByText("Nothing new in your campaigns.");
    for (const [button, opened] of [
      ["Open menu", page.getByRole("navigation", { name: "Main" })],
      ["Search", page.getByRole("dialog").getByRole("combobox")],
    ] as const) {
      await page.getByRole("button", { name: "Notifications" }).tap();
      await expect(list).toBeVisible();
      await page.getByRole("button", { name: button, exact: true }).tap();
      await expect(opened).toBeVisible();
      await expect(list).toHaveCount(0);
      await page.screenshot({ path: `e2e-screenshots/notifications-then-${button === "Search" ? "search" : "menu"}.png` });
      await page.keyboard.press("Escape");
      await expect(opened).toHaveCount(0);
      await expect(list).toHaveCount(0);
    }
  });
});
