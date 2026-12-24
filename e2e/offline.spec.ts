// In a connected campaign, losing the internet is said, and so is getting it back.
import { expect, test, type Page } from "@playwright/test";

const link = { kind: "firebase", apiKey: "not-a-real-key", projectId: "test-project" };
/** Everything sent to Firebase. */
const google = (url: URL) => url.hostname.endsWith(".googleapis.com");

/** A campaign joined from its file, connected through a Firebase project that answers `reply`. */
async function join(page: Page, connected = true) {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  if ((page.viewportSize()?.width ?? 0) < 768) await page.getByRole("button", { name: "Open menu" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  const at = "2026-01-01T00:00:00.000Z";
  const campaign = { id: "c1", name: "Table night", role: "player", ruleset: "5e-2024", createdAt: at, updatedAt: at, ...(connected ? { link } : {}) };
  await page
    .locator('main input[type="file"][multiple]')
    .first()
    .setInputFiles({ name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "weaver.campaign", version: 1, campaign })) });
  await expect(page.getByRole("heading", { name: "Table night" })).toBeVisible();
}

for (const [device, viewport] of [
  ["computer", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const)
  test.describe(device, () => {
    test.use({ viewport, reducedMotion: "reduce" });
    test("losing the internet and getting it back", async ({ page, context }) => {
      await context.route(google, (r) => r.fulfill({ status: 400, json: { error: { message: "TEST" } } }));
      await join(page);
      const message = page.locator("[data-sonner-toast]").filter({ hasText: "You're offline" });
      const note = page.getByRole("main").getByRole("status").filter({ hasText: "You're offline" });
      await expect(note).toHaveCount(0);
      await context.setOffline(true);
      await expect(message).toContainText("You won't receive updates from Table night");
      await expect(note).toBeVisible();
      await page.screenshot({ path: `e2e-screenshots/offline-${device}.png` });
      // Closing the message leaves the line on the campaign's page.
      await message.getByRole("button", { name: /close/i }).click();
      await expect(message).toHaveCount(0);
      await expect(note).toBeVisible();
      await context.setOffline(false);
      await expect(page.getByText("Connected again. Campaign updates are on their way.")).toBeVisible();
      await expect(note).toHaveCount(0);
    });
  });

test("a network without internet behind it is noticed too", async ({ page, context }) => {
  let reachable = false;
  await context.route(google, (r) => (reachable ? r.fulfill({ status: 400, json: { error: { message: "TEST" } } }) : r.abort()));
  await join(page);
  const message = page.locator("[data-sonner-toast]").filter({ hasText: "Can't reach your campaign" });
  await expect(message).toBeVisible({ timeout: 15_000 });
  reachable = true;
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByText("Connected again. Campaign updates are on their way.")).toBeVisible();
});

test("nothing is said without a connected campaign", async ({ page, context }) => {
  await join(page, false);
  await context.setOffline(true);
  await page.waitForTimeout(500);
  await expect(page.getByText("You're offline")).toHaveCount(0);
});
